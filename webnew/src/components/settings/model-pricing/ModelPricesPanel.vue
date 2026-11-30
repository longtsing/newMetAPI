<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  Code2,
  Eye,
  MoreHorizontal,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Undo2,
} from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppDropdown from '@/components/ui/AppDropdown.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import {
  DEFAULT_TOKEN_BILLING_EXPR,
  PRICING_FIELD_LABELS,
  PRICING_KEYS,
  PRICING_NUMERIC_KEYS,
  applyPluginExpressions,
  applyPricingValues,
  buildPricingChanges,
  combineBillingExpr,
  emptyOptions,
  fetchPricingIssues,
  formatJsonText,
  formatPricingValue,
  getPricingValue,
  isPricingConfigured,
  normalizeOptions,
  pluginExpressionsOf,
  pricingModeOf,
  pricingValuesByModel,
  validateJsonObject,
  type ModelPricingChange,
  type ModelPricingConfig,
  type PluginVariant,
  type PriceChangeView,
  type PricingIssue,
  type PricingItem,
  type PricingKey,
  type PricingMode,
  type PricingOptions,
  type PricingValues,
} from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'
import PluginPricingEditor from './PluginPricingEditor.vue'
import PriceChangesDialog from './PriceChangesDialog.vue'
import PriceIssueAlerts from './PriceIssueAlerts.vue'
import PricingExpressionEditor from './PricingExpressionEditor.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'models' | 'unset'
    editable?: boolean
  }>(),
  { variant: 'models', editable: true }
)

const emit = defineEmits<{
  (event: 'dirty-change', value: boolean): void
  (event: 'saved'): void
}>()

interface ModelRow {
  name: string
  saved: PricingValues
  draft: PricingValues
  effective: PricingValues
  version: string
  changed: boolean
  configured: boolean
  mode: string
  issueCount: number
  pluginCount: number
}

const loading = ref(false)
const saving = ref(false)
const resetting = ref(false)
const snapshot = ref<ModelPricingConfig>({ entries: [], options: emptyOptions(), empty_version: '' })
const draftOptions = ref<PricingOptions>(emptyOptions())
const pricingItems = ref<PricingItem[]>([])
const enabledModels = ref<string[]>([])
const editMode = ref<'visual' | 'json'>('visual')
const jsonDrafts = ref<PricingOptions>(emptyOptions())
const jsonErrors = ref<Partial<Record<PricingKey, string>>>({})
const keyword = ref('')
const modeFilter = ref('all')
const statusFilter = ref('all')
const selected = ref<Set<string>>(new Set())
const sourceModel = ref('')
const confirmOpen = ref(false)
const resetOpen = ref(false)
const changeViews = ref<PriceChangeView[]>([])
const exposeRatio = ref(false)
const savedExposeRatio = ref(false)
const issues = ref<PricingIssue[]>([])
const detailModel = ref('')
const detailFocusPlugin = ref('')
const detailBillingExpr = ref(DEFAULT_TOKEN_BILLING_EXPR)
const detailRequestRuleExpr = ref('')
const detailOpen = computed({
  get: () => Boolean(detailModel.value),
  set: (value: boolean) => {
    if (!value) detailModel.value = ''
  },
})

const baselineOptions = computed(() => normalizeOptions(snapshot.value.options))
const savedValues = computed(() => pricingValuesByModel(baselineOptions.value))
const draftValues = computed(() => pricingValuesByModel(draftOptions.value))
const changes = computed(() =>
  buildPricingChanges(snapshot.value, baselineOptions.value, draftOptions.value)
)
const exposeChanged = computed(() => exposeRatio.value !== savedExposeRatio.value)
const dirty = computed(() => changes.value.length > 0 || exposeChanged.value)

const columnDefs: Column[] = [
  { key: 'select', label: '', width: '36px' },
  { key: 'name', label: '模型', width: '220px' },
  { key: 'mode', label: '计费模式', width: '96px' },
  { key: 'ModelPrice', label: '按次价格', width: '140px' },
  { key: 'ModelRatio', label: '模型倍率', width: '110px' },
  { key: 'CompletionRatio', label: '补全倍率', width: '110px', hideOnMobile: true },
  { key: 'CacheRatio', label: '缓存倍率', width: '110px', hideOnMobile: true },
  { key: 'plugin', label: '插件', width: '110px', hideOnMobile: true },
  { key: 'issue', label: '告警', width: '90px' },
  { key: 'actions', label: '操作', width: '130px', sticky: true },
]

const allRows = computed<ModelRow[]>(() => {
  const entries = new Map(snapshot.value.entries.map((entry) => [entry.model_name, entry]))
  const priceItems = new Map(pricingItems.value.map((item) => [item.model_name, item]))
  let names: string[]
  if (props.variant === 'unset') {
    names = enabledModels.value.filter((name) => !isPricingConfigured(savedValues.value.get(name)))
  } else {
    names = [
      ...new Set([
        ...savedValues.value.keys(),
        ...draftValues.value.keys(),
        ...entries.keys(),
        ...priceItems.keys(),
      ]),
    ]
  }
  return names
    .map((name) => {
      const saved = savedValues.value.get(name) ?? {}
      const draft = draftValues.value.get(name) ?? {}
      const entry = entries.get(name)
      const item = priceItems.get(name)
      const effective: PricingValues = { ...(entry?.effective ?? {}) }
      if (item?.model_price !== undefined) effective.ModelPrice = item.model_price
      if (item?.model_ratio !== undefined) effective.ModelRatio = item.model_ratio
      if (item?.completion_ratio !== undefined) effective.CompletionRatio = item.completion_ratio
      if (item?.billing_mode !== undefined) effective['billing_setting.billing_mode'] = item.billing_mode
      if (item?.billing_expr !== undefined) effective['billing_setting.billing_expr'] = item.billing_expr
      const keys = new Set([...Object.keys(saved), ...Object.keys(draft)])
      const changed = [...keys].some(
        (key) => JSON.stringify(getPricingValue(saved, key)) !== JSON.stringify(getPricingValue(draft, key))
      )
      const mode =
        draft['billing_setting.billing_mode'] === 'tiered_expr'
          ? 'tiered_expr'
          : draft.ModelPrice !== undefined && draft.ModelPrice !== ''
            ? 'per-request'
            : 'per-token'
      return {
        name,
        saved,
        draft,
        effective,
        version: entry?.version ?? snapshot.value.empty_version ?? '',
        changed,
        configured: isPricingConfigured(saved),
        mode,
        issueCount: issues.value.filter((issue) => issue.model_name === name).length,
        pluginCount: entry?.plugin_variants?.length ?? 0,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
})

const rows = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return allRows.value.filter((row) => {
    if (term && !row.name.toLowerCase().includes(term)) return false
    if (modeFilter.value !== 'all' && row.mode !== modeFilter.value) return false
    if (statusFilter.value === 'changed' && !row.changed) return false
    if (statusFilter.value === 'configured' && !row.configured) return false
    if (statusFilter.value === 'unset' && row.configured) return false
    if (statusFilter.value === 'attention' && !row.issueCount) return false
    return true
  })
})

const modeOptions = [
  { label: '全部模式', value: 'all' },
  { label: '按 Token', value: 'per-token' },
  { label: '按次', value: 'per-request' },
  { label: '表达式', value: 'tiered_expr' },
]
const statusOptions = [
  { label: '全部状态', value: 'all' },
  { label: '已配置', value: 'configured' },
  { label: '未配置', value: 'unset' },
  { label: '有改动', value: 'changed' },
  { label: '需关注', value: 'attention' },
]
const jsonKeys = PRICING_KEYS
const hasJsonErrors = computed(() => Object.values(jsonErrors.value).some(Boolean))

function prettyOptions(options: PricingOptions): PricingOptions {
  return Object.fromEntries(
    PRICING_KEYS.map((key) => [key, formatJsonText(options[key]).text])
  ) as PricingOptions
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: ModelPricingConfig }>(
      '/api/option/model_pricing'
    )
    const data = res.data
    snapshot.value = {
      entries: data?.entries ?? [],
      options: normalizeOptions(data?.options),
      empty_version: data?.empty_version ?? '',
    }
    const baseline = prettyOptions(baselineOptions.value)
    draftOptions.value = { ...baseline }
    jsonDrafts.value = { ...baseline }
    jsonErrors.value = {}
    selected.value = new Set()
    sourceModel.value = ''
    try {
      const pricingRes = await api.get<{ success?: boolean; data?: PricingItem[] }>(
        '/api/pricing',
        undefined,
        { skipAuthHandler: true }
      )
      pricingItems.value = Array.isArray(pricingRes.data) ? pricingRes.data : []
    } catch {
      pricingItems.value = []
    }
    try {
      const enabledRes = await api.get<{ success?: boolean; data?: string[] }>(
        '/api/channel/models_enabled'
      )
      enabledModels.value = Array.isArray(enabledRes.data) ? enabledRes.data : []
    } catch {
      enabledModels.value = []
    }
    try {
      const optionRes = await api.get<{
        success?: boolean
        data?: { key: string; value: string }[]
      }>('/api/option/')
      const items = Array.isArray(optionRes.data) ? optionRes.data : []
      const raw = items.find((item) => item.key === 'ExposeRatioEnabled')?.value
      const enabled = raw === 'true' || raw === '1'
      savedExposeRatio.value = enabled
      exposeRatio.value = enabled
    } catch {
      savedExposeRatio.value = false
      exposeRatio.value = false
    }
    try {
      issues.value = await fetchPricingIssues()
    } catch {
      issues.value = []
    }
  } catch (error) {
    toastFromError(error, '加载模型定价失败')
  } finally {
    loading.value = false
  }
}

function displayValue(name: string, key: PricingKey): string {
  const value = draftValues.value.get(name)?.[key]
  if (value === undefined || value === '') return ''
  return String(value)
}

function placeholderOf(name: string, key: PricingKey): string {
  const value = allRows.value.find((row) => row.name === name)?.effective[key]
  const formatted = formatPricingValue(key, value)
  return formatted === '—' ? '' : `默认 ${formatted}`
}

function updateField(name: string, key: PricingKey, text: string) {
  const current = { ...(draftValues.value.get(name) ?? {}) } as Record<string, unknown>
  if (text.trim() === '') delete current[key]
  else if (PRICING_NUMERIC_KEYS.includes(key)) {
    const number = Number(text)
    if (!Number.isFinite(number) || number < 0) {
      toast.error('请输入有限的非负数字')
      return
    }
    current[key] = number
  } else {
    current[key] = text
  }
  const next = applyPricingValues(draftOptions.value, current as PricingValues, [name])
  draftOptions.value = next
  jsonDrafts.value = { ...jsonDrafts.value, [key]: next[key] }
  jsonErrors.value = { ...jsonErrors.value, [key]: undefined }
}

function restoreModel(name: string) {
  const saved = savedValues.value.get(name) ?? {}
  const full = Object.fromEntries(
    PRICING_KEYS.map((key) => [key, saved[key]])
  ) as PricingValues
  draftOptions.value = applyPricingValues(draftOptions.value, full, [name])
  syncJsonFromDraft()
}

function deleteModel(name: string) {
  draftOptions.value = applyPricingValues(draftOptions.value, emptyValues(), [name])
  syncJsonFromDraft()
}

function emptyValues(): PricingValues {
  return Object.fromEntries(PRICING_KEYS.map((key) => [key, undefined])) as PricingValues
}

function toggleSelect(name: string) {
  const next = new Set(selected.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  selected.value = next
}

function toggleAll() {
  selected.value = selected.value.size ? new Set() : new Set(rows.value.map((row) => row.name))
}

function setSource(name: string) {
  sourceModel.value = name
  toast.success(`已将 ${name} 设为批量复制来源`)
}

function batchCopy() {
  const from = sourceModel.value
  if (!from) {
    toast.error('请先选择一个来源模型')
    return
  }
  const targets = [...selected.value].filter((name) => name !== from)
  if (!targets.length) {
    toast.error('请至少选择一个目标模型')
    return
  }
  const values = { ...(draftValues.value.get(from) ?? {}) }
  delete values['billing_setting.plugin_billing_expr']
  const full = Object.fromEntries(
    PRICING_KEYS.map((key) => [key, values[key]])
  ) as PricingValues
  draftOptions.value = applyPricingValues(draftOptions.value, full, targets)
  syncJsonFromDraft()
  selected.value = new Set()
  toast.success(`已将 ${from} 的定价复制到 ${targets.length} 个模型`)
}

function syncJsonFromDraft() {
  jsonDrafts.value = prettyOptions(draftOptions.value)
  jsonErrors.value = {}
}

function toggleEditMode() {
  if (editMode.value === 'visual') {
    syncJsonFromDraft()
    editMode.value = 'json'
  } else {
    editMode.value = 'visual'
  }
}

function onJsonInput(key: PricingKey, text: string) {
  jsonDrafts.value = { ...jsonDrafts.value, [key]: text }
  const result = validateJsonObject(text)
  if (!result.valid || !result.value) {
    jsonErrors.value = { ...jsonErrors.value, [key]: result.error }
    return
  }
  jsonErrors.value = { ...jsonErrors.value, [key]: undefined }
  draftOptions.value = { ...draftOptions.value, [key]: JSON.stringify(result.value, null, 2) }
}

function formatJson(key: PricingKey) {
  const result = formatJsonText(jsonDrafts.value[key])
  jsonDrafts.value = { ...jsonDrafts.value, [key]: result.text }
  if (result.error) {
    jsonErrors.value = { ...jsonErrors.value, [key]: result.error }
  } else {
    onJsonInput(key, result.text)
  }
}

function discard() {
  draftOptions.value = prettyOptions(baselineOptions.value)
  exposeRatio.value = savedExposeRatio.value
  syncJsonFromDraft()
  toast.success('已放弃未保存的模型定价改动')
}

function detailValues(): PricingValues {
  return draftValues.value.get(detailModel.value) ?? {}
}

function detailVariants(): PluginVariant[] {
  return snapshot.value.entries.find((entry) => entry.model_name === detailModel.value)
    ?.plugin_variants ?? []
}

function openDetail(name: string, plugin = '') {
  detailModel.value = name
  detailFocusPlugin.value = plugin
  const values = draftValues.value.get(name) ?? {}
  detailBillingExpr.value =
    typeof values['billing_setting.billing_expr'] === 'string' && values['billing_setting.billing_expr']
      ? values['billing_setting.billing_expr']
      : DEFAULT_TOKEN_BILLING_EXPR
  detailRequestRuleExpr.value = ''
}

function detailUpdateValues(next: PricingValues) {
  draftOptions.value = applyPricingValues(draftOptions.value, next, [detailModel.value])
  syncJsonFromDraft()
}

function detailUpdateMode(next: PricingMode) {
  const patch: PricingValues = {
    'billing_setting.billing_mode': next === 'tiered_expr' ? 'tiered_expr' : 'ratio',
  }
  if (next === 'tiered_expr') {
    patch['billing_setting.billing_expr'] = combineBillingExpr(
      detailBillingExpr.value || DEFAULT_TOKEN_BILLING_EXPR,
      detailRequestRuleExpr.value
    )
  } else {
    patch['billing_setting.billing_expr'] = undefined
  }
  detailUpdateValues(patch)
}

function detailUpdateBillingExpr(expression: string) {
  detailBillingExpr.value = expression
  detailUpdateValues({
    'billing_setting.billing_expr': expression
      ? combineBillingExpr(expression, detailRequestRuleExpr.value)
      : undefined,
  })
}

function detailUpdateRequestRules(expression: string) {
  detailRequestRuleExpr.value = expression
  if (!detailBillingExpr.value) return
  detailUpdateValues({
    'billing_setting.billing_expr': combineBillingExpr(detailBillingExpr.value, expression),
  })
}

function detailUpdatePluginExpressions(expressions: Record<string, string>) {
  draftOptions.value = applyPluginExpressions(draftOptions.value, detailModel.value, expressions)
  syncJsonFromDraft()
}

async function detailCopyFrom(source: string) {
  try {
    const res = await api.get<{ success?: boolean; data?: ModelPricingConfig }>(
      '/api/option/model_pricing',
      { model: source }
    )
    const sourceValues = pricingValuesByModel(normalizeOptions(res.data?.options)).get(source)
    const expressions = pluginExpressionsOf(sourceValues)
    const applicable = Object.fromEntries(
      Object.entries(expressions).filter(([plugin]) =>
        detailVariants().some((variant) => variant.plugin_key === plugin)
      )
    )
    if (!Object.keys(applicable).length) {
      toast.info('来源模型没有当前插件可用定价')
      return
    }
    detailUpdatePluginExpressions({
      ...pluginExpressionsOf(detailValues()),
      ...applicable,
    })
    toast.success(`已复制 ${Object.keys(applicable).length} 个插件的定价`)
  } catch (error) {
    toastFromError(error, '复制来源定价失败')
  }
}

function focusIssue(model: string, plugin: string) {
  statusFilter.value = 'all'
  modeFilter.value = 'all'
  keyword.value = model
  openDetail(model, plugin)
}

function buildChangeViews(): PriceChangeView[] {
  return changes.value.map((change) => ({
    model_name: change.model_name,
    before: savedValues.value.get(change.model_name) ?? {},
    after: pricingValuesByModel(draftOptions.value).get(change.model_name) ?? {},
  }))
}

function requestSave() {
  if (!props.editable) return
  if (hasJsonErrors.value) {
    toast.error('请先修正 JSON 错误再保存')
    return
  }
  if (!dirty.value) {
    toast.info('没有需要保存的模型定价改动')
    return
  }
  // 仅切换了「公开倍率信息」时无需价格变更确认。
  if (!changes.value.length) {
    void doSave()
    return
  }
  changeViews.value = buildChangeViews()
  confirmOpen.value = true
}

async function doSave() {
  const list: ModelPricingChange[] = changes.value
  const saveExpose = exposeChanged.value
  if (!list.length && !saveExpose) return
  saving.value = true
  try {
    if (list.length) await api.patch('/api/option/model_pricing', { changes: list })
    if (saveExpose) {
      await api.put('/api/option/', {
        key: 'ExposeRatioEnabled',
        value: exposeRatio.value ? 'true' : 'false',
      })
    }
    toast.success(list.length ? `已保存 ${list.length} 个模型的定价` : '已保存倍率公开设置')
    confirmOpen.value = false
    await load()
    emit('saved')
  } catch (error) {
    toastFromError(error, '保存模型定价失败')
  } finally {
    saving.value = false
  }
}

function requestReset() {
  if (props.editable) resetOpen.value = true
}

async function doReset() {
  resetting.value = true
  try {
    const list: ModelPricingChange[] = snapshot.value.entries.map((entry) => ({
      model_name: entry.model_name,
      expected_version: entry.version,
      pricing: {},
      reset: true,
    }))
    if (list.length) await api.patch('/api/option/model_pricing', { changes: list })
    toast.success('已重置所有模型价格')
    resetOpen.value = false
    await load()
    emit('saved')
  } catch (error) {
    toastFromError(error, '重置模型价格失败')
  } finally {
    resetting.value = false
  }
}

watch(dirty, (value) => emit('dirty-change', value))
onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <PriceIssueAlerts
      v-if="variant === 'models'"
      :issues="issues"
      :showing-attention="statusFilter === 'attention'"
      :editable="editable"
      @review="statusFilter = 'attention'"
      @show-all="statusFilter = 'all'"
      @focus="focusIssue"
    />

    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-48 flex-1 sm:max-w-64">
        <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <AppInput v-model="keyword" size="sm" placeholder="搜索模型名称" class="pl-8" />
      </div>
      <div class="w-32">
        <AppSelect v-model="modeFilter" size="sm" :options="modeOptions" />
      </div>
      <div v-if="variant === 'models'" class="w-32">
        <AppSelect v-model="statusFilter" size="sm" :options="statusOptions" />
      </div>
      <label v-if="variant === 'models'" class="flex items-center gap-2 text-xs text-muted-foreground">
        <AppSwitch
          :model-value="exposeRatio"
          :disabled="!editable"
          @update:model-value="exposeRatio = $event"
        />
        公开倍率信息
      </label>
      <div class="ml-auto flex flex-wrap items-center gap-2">
        <span v-if="dirty" class="text-[11px] text-warning">
          {{ changes.length + (exposeChanged ? 1 : 0) }} 项未保存
        </span>
        <AppButton size="sm" variant="outline" :disabled="!editable" @click="toggleEditMode">
          <Code2 v-if="editMode === 'visual'" class="size-3.5" />
          <Eye v-else class="size-3.5" />
          {{ editMode === 'visual' ? '切换 JSON' : '切换可视化' }}
        </AppButton>
        <AppButton size="sm" variant="outline" :disabled="!dirty || !editable" @click="discard">
          <Undo2 class="size-3.5" /> 放弃改动
        </AppButton>
        <AppButton size="sm" variant="destructive" :loading="resetting" :disabled="!editable" @click="requestReset">
          <RotateCcw class="size-3.5" /> 重置全部
        </AppButton>
        <AppButton size="sm" :loading="saving" :disabled="!dirty || !editable" @click="requestSave">
          <Save class="size-3.5" /> 保存价格
        </AppButton>
      </div>
    </div>

    <div
      v-if="!editable"
      class="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
    >
      当前账号无权修改模型定价，仅可查看。
    </div>

    <div v-if="selected.size" class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-accent/30 px-3 py-2">
      <span class="text-xs text-muted-foreground">已选择 {{ selected.size }} 个模型</span>
      <AppButton size="sm" variant="outline" :disabled="!editable" @click="batchCopy">
        将 {{ sourceModel || '来源模型' }} 的定价复制到所选
      </AppButton>
      <AppButton size="sm" variant="ghost" @click="selected = new Set()">清空选择</AppButton>
    </div>

    <template v-if="editMode === 'visual'">
      <DataTable
        :columns="columnDefs"
        :rows="rows"
        row-key="name"
        :loading="loading"
        min-width="900px"
        empty-title="没有匹配的模型"
        empty-description="可切换 JSON 模式添加新模型，或在未设置价格页签中配置。"
      >
        <template #cell-select="{ row }">
          <input
            type="checkbox"
            class="size-3.5 accent-primary"
            :checked="selected.has(row.name)"
            :disabled="!editable"
            @change="toggleSelect(row.name)"
          />
        </template>
        <template #cell-name="{ row }">
          <div class="space-y-0.5">
            <div class="flex items-center gap-1.5">
              <span class="font-medium">{{ row.name }}</span>
              <span v-if="row.changed" class="size-1.5 rounded-full bg-warning" title="有未保存改动" />
            </div>
            <p class="text-[10px] text-muted-foreground">
              {{ row.configured ? '已配置价格' : '使用默认价格' }}
              <span v-if="sourceModel === row.name" class="text-primary">· 批量复制来源</span>
            </p>
          </div>
        </template>
        <template #cell-mode="{ row }">
          <span class="text-[11px] text-muted-foreground">
            {{ row.mode === 'tiered_expr' ? '表达式' : row.mode === 'per-request' ? '按次' : '按 Token' }}
          </span>
        </template>
        <template v-for="key in PRICING_NUMERIC_KEYS" :key="key" #[`cell-${key}`]="{ row }">
          <AppInput
            :model-value="displayValue(row.name, key)"
            size="sm"
            type="number"
            :placeholder="placeholderOf(row.name, key)"
            :disabled="!editable"
            @update:model-value="updateField(row.name, key, $event)"
          />
          <p
            v-if="key === 'ModelPrice' && displayValue(row.name, key)"
            class="mt-0.5 text-[10px] text-muted-foreground"
          >
            {{ formatBillingCurrencyFromUSD(Number(displayValue(row.name, key)), { digitsLarge: 4, digitsSmall: 4, abbreviate: false }) }}
          </p>
        </template>
        <template #cell-plugin="{ row }">
          <div class="flex flex-wrap items-center gap-1">
            <span v-if="row.pluginCount" class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {{ row.pluginCount }} 个变体
            </span>
            <span v-else class="text-[10px] text-muted-foreground">—</span>
          </div>
        </template>
        <template #cell-issue="{ row }">
          <button
            v-if="row.issueCount"
            class="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] text-warning hover:bg-warning/25"
            @click="focusIssue(row.name, '')"
          >
            {{ row.issueCount }} 项
          </button>
          <span v-else class="text-[10px] text-muted-foreground">—</span>
        </template>
        <template #cell-actions="{ row }">
          <AppDropdown>
            <template #trigger>
              <AppButton size="icon" variant="ghost" :disabled="!editable">
                <MoreHorizontal class="size-4" />
              </AppButton>
            </template>
            <template #content>
              <button class="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" @click="openDetail(row.name)">
                <Settings2 class="mr-1 inline size-3.5" />配置表达式 / 插件变体
              </button>
              <button class="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" @click="setSource(row.name)">
                设为批量复制来源
              </button>
              <button class="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" @click="restoreModel(row.name)">
                恢复此模型已保存价格
              </button>
              <button
                v-if="variant === 'models'"
                class="block w-full rounded px-2 py-1.5 text-left text-xs text-destructive hover:bg-accent"
                @click="deleteModel(row.name)"
              >
                清除此模型价格
              </button>
            </template>
          </AppDropdown>
        </template>
        <template #empty>
          <AppButton size="sm" variant="outline" @click="toggleEditMode">切换到 JSON 模式添加模型</AppButton>
        </template>
      </DataTable>
      <div class="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>共 {{ rows.length }} 个模型，点击行内输入框直接编辑价格 / 倍率。</span>
        <AppButton size="sm" variant="ghost" @click="toggleAll">{{ selected.size ? '取消全选' : '全选当前页' }}</AppButton>
      </div>
    </template>

    <template v-else>
      <div class="grid gap-x-5 gap-y-4 lg:grid-cols-2">
        <div v-for="key in jsonKeys" :key="key" class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-medium">{{ PRICING_FIELD_LABELS[key] }}</label>
            <AppButton size="sm" variant="ghost" @click="formatJson(key)">格式化</AppButton>
          </div>
          <AppTextarea
            :model-value="jsonDrafts[key]"
            :rows="4"
            class="font-mono text-[11px]"
            :class="jsonErrors[key] ? 'border-destructive' : ''"
            @update:model-value="onJsonInput(key, $event)"
          />
          <p v-if="jsonErrors[key]" class="text-[11px] text-destructive">{{ jsonErrors[key] }}</p>
          <p v-else class="text-[10px] text-muted-foreground">
            JSON 对象：模型名 → {{ PRICING_NUMERIC_KEYS.includes(key) ? '数字' : '字符串' }}
            <template v-if="key === 'ModelPrice'">（{{ formatBillingCurrencyFromUSD(1, { digitsLarge: 2, digitsSmall: 2 }) }} 等 USD 金额）</template>
          </p>
        </div>
      </div>
    </template>

    <PriceChangesDialog
      v-model="confirmOpen"
      :changes="changeViews"
      :saving="saving"
      @confirm="doSave"
    />

    <AppDialog v-model="resetOpen" title="重置所有模型价格" description="这将清除所有自定义定价并恢复为上游默认值。" size="md">
      <p class="text-sm text-muted-foreground">该操作不可撤销，请在确认后继续。</p>
      <template #footer>
        <AppButton variant="outline" @click="resetOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="resetting" @click="doReset">确认重置</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="detailOpen"
      :title="`定价车道 · ${detailModel}`"
      description="配置计费表达式与插件变体价格，改动合并到当前草稿后统一保存。"
      size="lg"
    >
      <div class="space-y-4">
        <PluginPricingEditor
          :model-name="detailModel"
          :variants="detailVariants()"
          :expressions="pluginExpressionsOf(detailValues())"
          :model-expression="combineBillingExpr(detailBillingExpr, detailRequestRuleExpr)"
          :mode="pricingModeOf(detailValues())"
          :editable="editable"
          :models="[...draftValues.keys()]"
          :focus-plugin="detailFocusPlugin"
          @update:expressions="detailUpdatePluginExpressions"
          @copy-from="detailCopyFrom"
        >
          <PricingExpressionEditor
            :model-name="detailModel"
            :values="detailValues()"
            :mode="pricingModeOf(detailValues())"
            :billing-expr="detailBillingExpr"
            :request-rule-expr="detailRequestRuleExpr"
            :editable="editable"
            @update:values="detailUpdateValues"
            @update:mode="detailUpdateMode"
            @update:billing-expr="detailUpdateBillingExpr"
            @update:request-rule-expr="detailUpdateRequestRules"
          />
        </PluginPricingEditor>
      </div>
      <template #footer>
        <AppButton @click="detailOpen = false">完成</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
