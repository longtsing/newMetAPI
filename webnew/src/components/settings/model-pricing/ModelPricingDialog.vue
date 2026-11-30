<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { getCurrencyConfig } from '@/lib/currency'
import {
  DEFAULT_TOKEN_BILLING_EXPR,
  PLUGIN_EXPR_KEY,
  applyPricingValues,
  applyPluginExpressions,
  buildPricingChanges,
  combineBillingExpr,
  emptyOptions,
  fetchPricingIssues,
  formatPricingValue,
  normalizeOptions,
  pluginExpressionsOf,
  pricingModeOf,
  pricingValuesByModel,
  type ModelPricingConfig,
  type PricingEffectivePreview,
  type PricingIssue,
  type PricingMode,
  type PricingOptions,
  type PricingValues,
  type PluginVariant,
} from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'
import PluginPricingEditor from './PluginPricingEditor.vue'
import PricingExpressionEditor from './PricingExpressionEditor.vue'
import PriceIssueAlerts from './PriceIssueAlerts.vue'

const props = defineProps<{
  modelValue: boolean
  modelName: string
  editable?: boolean
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const currencyConfig = computed(getCurrencyConfig)
const currencySymbol = computed(() => {
  const config = currencyConfig.value
  if (config.quotaDisplayType === 'CNY') return '¥'
  if (config.quotaDisplayType === 'CUSTOM') return config.customCurrencySymbol.trim() || '¤'
  return '$'
})
const exchangeRate = computed(() => {
  const config = currencyConfig.value
  if (config.quotaDisplayType === 'CNY') return config.usdExchangeRate || 1
  if (config.quotaDisplayType === 'CUSTOM') return config.customCurrencyExchangeRate || 1
  return 1
})

const loading = ref(false)
const saving = ref(false)
const snapshot = ref<ModelPricingConfig>({ entries: [], options: emptyOptions(), empty_version: '' })
const baseline = ref<PricingOptions>(emptyOptions())
const draft = ref<PricingOptions>(emptyOptions())
const billingExpr = ref(DEFAULT_TOKEN_BILLING_EXPR)
const requestRuleExpr = ref('')
const preview = ref<PricingEffectivePreview | null>(null)
const issues = ref<PricingIssue[]>([])
const allModels = ref<string[]>([])

const values = computed<PricingValues>(
  () => pricingValuesByModel(draft.value).get(props.modelName) ?? {}
)
const entry = computed(() =>
  snapshot.value.entries.find((item) => item.model_name === props.modelName)
)
const variants = computed<PluginVariant[]>(() => entry.value?.plugin_variants ?? [])
const mode = computed<PricingMode>(() => pricingModeOf(values.value))
const pluginExpressions = computed(() => pluginExpressionsOf(values.value))
const modelExpression = computed(() =>
  combineBillingExpr(
    typeof values.value['billing_setting.billing_expr'] === 'string'
      ? values.value['billing_setting.billing_expr']
      : billingExpr.value,
    requestRuleExpr.value
  )
)
const modelIssues = computed(() =>
  issues.value.filter((issue) => issue.model_name === props.modelName)
)
const changed = computed(() => {
  const before = pricingValuesByModel(baseline.value).get(props.modelName) ?? {}
  const keys = new Set([...Object.keys(before), ...Object.keys(values.value)])
  return [...keys].some(
    (key) =>
      JSON.stringify((before as Record<string, unknown>)[key]) !==
      JSON.stringify((values.value as Record<string, unknown>)[key])
  )
})

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: ModelPricingConfig }>(
      '/api/option/model_pricing',
      { model: props.modelName }
    )
    const data = res.data
    snapshot.value = {
      entries: data?.entries ?? [],
      options: normalizeOptions(data?.options),
      empty_version: data?.empty_version ?? '',
    }
    baseline.value = normalizeOptions(data?.options)
    draft.value = { ...baseline.value }
    const loaded = pricingValuesByModel(draft.value).get(props.modelName) ?? {}
    billingExpr.value =
      typeof loaded['billing_setting.billing_expr'] === 'string' && loaded['billing_setting.billing_expr']
        ? loaded['billing_setting.billing_expr']
        : DEFAULT_TOKEN_BILLING_EXPR
    requestRuleExpr.value = ''
    preview.value = null
    allModels.value = [
      ...new Set([
        ...(data?.entries ?? []).map((item) => item.model_name),
        ...pricingValuesByModel(baseline.value).keys(),
      ]),
    ]
  } catch (error) {
    toastFromError(error, '加载模型定价失败')
  } finally {
    loading.value = false
  }
}

async function loadIssues() {
  try {
    issues.value = await fetchPricingIssues()
  } catch {
    issues.value = []
  }
}

watch(
  () => [props.modelValue, props.modelName] as const,
  ([visible]) => {
    if (visible && props.modelName) {
      void load()
      void loadIssues()
    }
  },
  { immediate: true }
)

function updateValues(next: PricingValues) {
  draft.value = applyPricingValues(draft.value, next, [props.modelName])
}

function changeMode(next: PricingMode) {
  const patch: PricingValues = {
    'billing_setting.billing_mode': next === 'tiered_expr' ? 'tiered_expr' : 'ratio',
  }
  if (next === 'tiered_expr') {
    if (!billingExpr.value || billingExpr.value === DEFAULT_TOKEN_BILLING_EXPR) {
      const saved = values.value['billing_setting.billing_expr']
      billingExpr.value =
        typeof saved === 'string' && saved ? saved : DEFAULT_TOKEN_BILLING_EXPR
    }
    patch['billing_setting.billing_expr'] = combineBillingExpr(billingExpr.value, requestRuleExpr.value)
  } else {
    patch['billing_setting.billing_expr'] = undefined
  }
  draft.value = applyPricingValues(draft.value, patch, [props.modelName])
}

function changeBillingExpr(expression: string) {
  billingExpr.value = expression
  const patch: PricingValues = {}
  patch['billing_setting.billing_expr'] = expression
    ? combineBillingExpr(expression, requestRuleExpr.value)
    : undefined
  draft.value = applyPricingValues(draft.value, patch, [props.modelName])
}

function changeRequestRules(expression: string) {
  requestRuleExpr.value = expression
  if (!billingExpr.value) return
  draft.value = applyPricingValues(
    draft.value,
    { 'billing_setting.billing_expr': combineBillingExpr(billingExpr.value, expression) },
    [props.modelName]
  )
}

function changePluginExpressions(expressions: Record<string, string>) {
  draft.value = applyPluginExpressions(draft.value, props.modelName, expressions)
}

async function copySource(source: string) {
  try {
    const res = await api.get<{ success?: boolean; data?: ModelPricingConfig }>(
      '/api/option/model_pricing',
      { model: source }
    )
    const sourceValues = pricingValuesByModel(
      normalizeOptions(res.data?.options)
    ).get(source)
    const expressions = pluginExpressionsOf(sourceValues)
    const applicable = Object.fromEntries(
      Object.entries(expressions).filter(([plugin]) =>
        variants.value.some((variant) => variant.plugin_key === plugin)
      )
    )
    if (!Object.keys(applicable).length) {
      toast.info('来源模型没有当前插件可用定价')
      return
    }
    changePluginExpressions({ ...pluginExpressions.value, ...applicable })
    toast.success(`已复制 ${Object.keys(applicable).length} 个插件的定价`)
  } catch (error) {
    toastFromError(error, '复制来源定价失败')
  }
}

async function save(reset = false) {
  saving.value = true
  try {
    const changes = reset
      ? [
          {
            model_name: props.modelName,
            expected_version: entry.value?.version ?? snapshot.value.empty_version ?? '',
            pricing: {},
            reset: true,
          },
        ]
      : buildPricingChanges(snapshot.value, baseline.value, draft.value)
    if (!changes.length) {
      toast.info('没有需要保存的定价改动')
      return
    }
    await api.patch('/api/option/model_pricing', { changes })
    toast.success(reset ? '定价已重置' : '定价已保存')
    open.value = false
    emit('saved')
  } catch (error) {
    toastFromError(error, '保存定价失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog
    v-model="open"
    :title="`模型定价 · ${modelName}`"
    description="配置计费车道、计费表达式与插件变体价格；数值以 USD 存储，按当前货币展示。"
    size="lg"
  >
    <div v-if="loading" class="py-10 text-center text-xs text-muted-foreground">正在加载定价…</div>
    <div v-else class="space-y-4">
      <PriceIssueAlerts
        :issues="modelIssues"
        :editable="editable !== false"
        @review="() => {}"
        @show-all="() => {}"
        @focus="() => {}"
      />

      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div class="min-w-0 space-y-4">
          <PluginPricingEditor
            :model-name="modelName"
            :variants="variants"
            :expressions="pluginExpressions"
            :model-expression="modelExpression"
            :mode="mode"
            :editable="editable !== false"
            :models="allModels"
            @update:expressions="changePluginExpressions"
            @copy-from="copySource"
          >
            <PricingExpressionEditor
              :model-name="modelName"
              :values="values"
              :mode="mode"
              :billing-expr="billingExpr"
              :request-rule-expr="requestRuleExpr"
              :editable="editable !== false"
              :currency-symbol="currencySymbol"
              :exchange-rate="exchangeRate"
              @update:values="updateValues"
              @update:mode="changeMode"
              @update:billing-expr="changeBillingExpr"
              @update:request-rule-expr="changeRequestRules"
              @preview-change="preview = $event"
            />
          </PluginPricingEditor>
        </div>

        <aside class="min-w-0 space-y-2 rounded-lg border border-border bg-muted/20 p-3">
          <p class="text-xs font-medium">当前生效价格</p>
          <div v-if="preview?.effective" class="space-y-1.5">
            <div
              v-for="[key, value] in Object.entries(preview.effective)"
              :key="key"
              class="flex flex-wrap items-baseline justify-between gap-2 text-[11px]"
            >
              <span class="truncate text-muted-foreground">{{ key }}</span>
              <span class="font-mono">{{ formatPricingValue(key, value) }}</span>
            </div>
          </div>
          <p v-else class="text-[11px] text-muted-foreground">预览加载中或不可用。</p>
          <div v-if="variants.length" class="border-t border-border pt-2 text-[11px] text-muted-foreground">
            {{ variants.length }} 个插件变体，其中
            {{ variants.filter((variant) => variant.stale).length }} 个已下线
          </div>
        </aside>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton
        v-if="editable !== false"
        variant="destructive"
        :loading="saving"
        @click="save(true)"
      >
        重置覆盖
      </AppButton>
      <AppButton
        :loading="saving"
        :disabled="!changed || editable === false"
        @click="save(false)"
      >
        保存定价
      </AppButton>
    </template>
  </AppDialog>
</template>
