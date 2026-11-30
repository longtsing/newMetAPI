<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle, Code2, Eye, RefreshCw, WandSparkles } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { api } from '@/lib/api'
import {
  DEFAULT_TOKEN_BILLING_EXPR,
  PRICING_FIELD_LABELS,
  PRICING_NUMERIC_KEYS,
  combineBillingExpr,
  formatPricingValue,
  pricingForPreview,
  previewPricingConversion,
  previewPricingEffective,
  type PricingConversionPreview,
  type PricingEffectivePreview,
  type PricingMode,
  type PricingValues,
} from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'

const props = withDefaults(
  defineProps<{
    modelName: string
    values: PricingValues
    mode: PricingMode
    billingExpr: string
    requestRuleExpr: string
    editable?: boolean
    currencySymbol?: string
    exchangeRate?: number
  }>(),
  { editable: true, currencySymbol: '$', exchangeRate: 1 }
)

const emit = defineEmits<{
  (event: 'update:values', value: PricingValues): void
  (event: 'update:mode', value: PricingMode): void
  (event: 'update:billingExpr', value: string): void
  (event: 'update:requestRuleExpr', value: string): void
  (event: 'preview-change', value: PricingEffectivePreview | null): void
}>()

const conversion = ref<PricingConversionPreview | null>(null)
const conversionOpen = ref(false)
const conversionReason = ref('')
const converting = ref(false)
const previewing = ref(false)
const jsonMode = ref(false)
const jsonDraft = ref('')
const jsonError = ref('')

const presets = [
  { label: 'Token 默认', expr: DEFAULT_TOKEN_BILLING_EXPR },
  { label: '按次固定', expr: 'fixed(0.01)' },
  { label: '输入+输出', expr: 'tier("base", p * 2 + c * 6)' },
]

const modeTabs = [
  { key: 'tiered_expr', label: '表达式' },
  { key: 'per-token', label: '按 Token（旧版）' },
  { key: 'per-request', label: '按次（旧版）' },
] as const

const lanes = [
  { key: 'ModelRatio', label: '输入价格（每 1M）', placeholder: '3' },
  { key: 'CompletionRatio', label: '补全价格（每 1M）', placeholder: '15' },
  { key: 'CacheRatio', label: '缓存命中价格（每 1M）', placeholder: '0.3' },
  { key: 'CreateCacheRatio', label: '缓存写入价格（每 1M）', placeholder: '3.75' },
  { key: 'ImageRatio', label: '图片输入价格（每 1M）', placeholder: '2.5' },
  { key: 'AudioRatio', label: '音频输入价格（每 1M）', placeholder: '3.81' },
  { key: 'AudioCompletionRatio', label: '音频输出价格（每 1M）', placeholder: '15.11' },
] as const

function num(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function displayPrice(usd: number): string {
  const value = usd * props.exchangeRate
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)))
}

/** 将倍率换算成展示货币下每 1M tokens 的价格。 */
function ratioToDisplay(ratioKey: string): string {
  const ratio = num(props.values[ratioKey as keyof PricingValues])
  if (ratio === null) return ''
  return displayPrice(ratio * 2)
}

function displayToRatio(ratioKey: string, text: string) {
  const next = { ...props.values }
  if (!text.trim()) {
    delete next[ratioKey as keyof PricingValues]
    emit('update:values', next)
    return
  }
  const price = Number(text)
  if (!Number.isFinite(price) || price < 0) {
    toast.error('请输入有限的非负价格')
    return
  }
  const ratio = price / (props.exchangeRate || 1) / 2
  ;(next as Record<string, unknown>)[ratioKey] = ratio
  emit('update:values', next)
}

function modelPriceDisplay(): string {
  const value = num(props.values.ModelPrice)
  return value === null ? '' : displayPrice(value)
}

function setModelPrice(text: string) {
  const next = { ...props.values }
  if (!text.trim()) {
    delete next.ModelPrice
    emit('update:values', next)
    return
  }
  const amount = Number(text)
  if (!Number.isFinite(amount) || amount < 0) {
    toast.error('请输入有限的非负价格')
    return
  }
  next.ModelPrice = amount / (props.exchangeRate || 1)
  emit('update:values', next)
}

const effectiveExpr = computed(() =>
  combineBillingExpr(props.billingExpr, props.requestRuleExpr)
)

const warnings = computed(() => {
  const next: string[] = []
  const price = num(props.values.ModelPrice)
  const ratioKeys = ['ModelRatio', 'CompletionRatio', 'CacheRatio', 'CreateCacheRatio', 'ImageRatio', 'AudioRatio', 'AudioCompletionRatio']
  if (price !== null && ratioKeys.some((key) => num(props.values[key as keyof PricingValues]) !== null)) {
    next.push('该模型同时存在按次价格与 Token 倍率，保存当前模式会覆盖冲突字段。')
  }
  if (props.mode === 'per-token') {
    const input = ratioToDisplay('ModelRatio')
    const dependent = lanes.slice(1).some((lane) => ratioToDisplay(lane.key) !== '')
    if (!input && dependent) next.push('保存依赖价格前请先填写输入价格。')
    if (ratioToDisplay('AudioCompletionRatio') && !ratioToDisplay('AudioRatio')) {
      next.push('音频输出价格需要先填写音频输入价格。')
    }
  }
  return next
})

async function refreshPreview() {
  if (!props.modelName) return
  previewing.value = true
  try {
    const pricing = pricingForPreview(props.values, props.mode, props.billingExpr, props.requestRuleExpr)
    const result = await previewPricingEffective(props.modelName, pricing)
    emit('preview-change', result)
  } catch (error) {
    emit('preview-change', null)
    toastFromError(error, '预览定价失败')
  } finally {
    previewing.value = false
  }
}

let previewTimer: number | undefined
watch(
  () => [props.values, props.mode, props.billingExpr, props.requestRuleExpr],
  () => {
    window.clearTimeout(previewTimer)
    previewTimer = window.setTimeout(() => void refreshPreview(), 400)
  },
  { deep: true, immediate: true }
)

async function convert() {
  converting.value = true
  conversionReason.value = ''
  try {
    const pricing = pricingForPreview(props.values, props.mode, props.billingExpr, props.requestRuleExpr)
    const result = await previewPricingConversion(props.modelName, pricing)
    if (result.unsupported_reason) {
      conversionReason.value = result.unsupported_reason
      return
    }
    if (!result.expression) {
      conversionReason.value = '当前定价无法转换为表达式，请改用 JSON 模式编辑。'
      return
    }
    conversion.value = result
    conversionOpen.value = true
  } catch (error) {
    toastFromError(error, '生成表达式预览失败')
  } finally {
    converting.value = false
  }
}

function applyConversion() {
  if (!conversion.value?.expression) return
  emit('update:billingExpr', conversion.value.expression)
  emit('update:mode', 'tiered_expr')
  conversion.value = null
  conversionOpen.value = false
  toast.success('已应用到草稿，保存后生效')
}

function openJson() {
  jsonDraft.value = JSON.stringify(props.values, null, 2)
  jsonError.value = ''
  jsonMode.value = true
}

function applyJson() {
  try {
    const parsed: unknown = JSON.parse(jsonDraft.value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      jsonError.value = 'JSON 顶层必须是对象'
      return
    }
    const next: PricingValues = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' || typeof value === 'string') {
        ;(next as Record<string, unknown>)[key] = value
      } else if (key === 'billing_setting.plugin_billing_expr' && value && typeof value === 'object') {
        ;(next as Record<string, unknown>)[key] = value
      } else {
        jsonError.value = `键「${key}」的值必须是数字或字符串`
        return
      }
    }
    emit('update:values', next)
    jsonMode.value = false
    toast.success('JSON 草稿已应用')
  } catch (error) {
    jsonError.value = error instanceof Error ? error.message : 'JSON 语法错误'
  }
}

const previewRows = computed(() => Object.entries(props.values).filter(([, value]) => value !== undefined && value !== ''))
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
      <button
        v-for="tab in modeTabs"
        :key="tab.key"
        class="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
        :class="
          mode === tab.key
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="emit('update:mode', tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <div
      v-if="mode !== 'tiered_expr'"
      class="space-y-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5 text-xs"
    >
      <p class="flex items-center gap-1.5 font-medium text-warning">
        <AlertTriangle class="size-3.5" /> 旧版定价已弃用
      </p>
      <p class="text-muted-foreground">
        建议将当前价格转换为表达式草稿，保存后即可用统一的车道计费。
      </p>
      <AppButton
        size="sm"
        :loading="converting"
        :disabled="!editable || Boolean(billingExpr.trim())"
        @click="convert"
      >
        <WandSparkles class="size-3.5" /> 转换为表达式
      </AppButton>
      <p v-if="billingExpr.trim()" class="text-[11px] text-muted-foreground">
        已有表达式草稿，请在“表达式”页签继续编辑。
      </p>
      <p v-if="conversionReason" role="status" class="text-[11px] text-warning">{{ conversionReason }}</p>
      <p class="text-[10px] text-muted-foreground">
        转换后与普通计费一致：保留有效单价，但舍入后的单次扣费可能略有差异。
      </p>
    </div>

    <div v-if="warnings.length" class="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-[11px] text-destructive">
      <p v-for="warning in warnings" :key="warning" class="flex items-start gap-1.5">
        <AlertTriangle class="mt-0.5 size-3.5 shrink-0" /> {{ warning }}
      </p>
    </div>

    <template v-if="mode === 'tiered_expr'">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-medium">计费表达式</label>
          <AppButton size="sm" variant="ghost" :disabled="!editable" @click="emit('update:billingExpr', DEFAULT_TOKEN_BILLING_EXPR)">
            恢复默认
          </AppButton>
        </div>
        <AppTextarea
          :model-value="billingExpr"
          :rows="5"
          class="font-mono text-[11px]"
          :disabled="!editable"
          placeholder='tier("base", p * 2 + c * 6)'
          @update:model-value="emit('update:billingExpr', $event)"
        />
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="preset in presets"
            :key="preset.label"
            class="rounded border border-border bg-muted/40 px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
            :disabled="!editable"
            @click="emit('update:billingExpr', preset.expr)"
          >
            {{ preset.label }}
          </button>
        </div>
        <p class="text-[10px] text-muted-foreground">
          表达式始终以 USD 计价；保存时后端会校验语法与插件兼容性。
        </p>
      </div>
      <div class="space-y-1.5">
        <label class="text-xs font-medium">请求规则（可选，乘数）</label>
        <AppInput
          :model-value="requestRuleExpr"
          size="sm"
          class="font-mono text-[11px]"
          :disabled="!editable"
          placeholder='when(...) * 1.5'
          @update:model-value="emit('update:requestRuleExpr', $event)"
        />
        <p class="text-[10px] text-muted-foreground">最终表达式：{{ effectiveExpr || '（空）' }}</p>
      </div>
    </template>

    <template v-else-if="mode === 'per-request'">
      <label class="block space-y-1.5">
        <span class="text-xs font-medium">固定价格（{{ currencySymbol }} / 次）</span>
        <AppInput
          :model-value="modelPriceDisplay()"
          size="sm"
          type="number"
          step="any"
          :disabled="!editable"
          placeholder="0.01"
          @update:model-value="setModelPrice"
        />
        <span class="block text-[10px] text-muted-foreground">
          存储为 USD：{{ formatPricingValue('ModelPrice', values.ModelPrice) }}
        </span>
      </label>
    </template>

    <template v-else>
      <div class="grid gap-3 sm:grid-cols-2">
        <label v-for="lane in lanes" :key="lane.key" class="space-y-1">
          <span class="text-xs font-medium">{{ lane.label }}（{{ currencySymbol }}）</span>
          <AppInput
            :model-value="ratioToDisplay(lane.key)"
            size="sm"
            type="number"
            step="any"
            :disabled="!editable"
            :placeholder="lane.placeholder"
            @update:model-value="displayToRatio(lane.key, $event)"
          />
        </label>
      </div>
    </template>

    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
      <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
        <AppButton size="sm" variant="ghost" @click="openJson">
          <Code2 class="size-3.5" /> JSON 兜底编辑
        </AppButton>
        <AppButton size="sm" variant="ghost" :loading="previewing" @click="refreshPreview">
          <RefreshCw class="size-3.5" /> 刷新预览
        </AppButton>
      </div>
      <span class="text-[11px] text-muted-foreground">
        {{ previewRows.length }} 个定价字段
      </span>
    </div>

    <AppDialog v-model="jsonMode" title="JSON 兜底编辑" description="直接编辑草稿字段，保存前请确认数值合法。" size="lg">
      <div class="space-y-2">
        <AppTextarea v-model="jsonDraft" :rows="14" class="font-mono text-[11px]" />
        <p v-if="jsonError" class="text-[11px] text-destructive">{{ jsonError }}</p>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="jsonMode = false">取消</AppButton>
        <AppButton @click="applyJson">应用到草稿</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="conversionOpen"
      title="预览计费表达式转换"
      description="确认后将表达式写入草稿，保存模型定价后生效。"
      size="lg"
    >
      <div v-if="conversion" class="space-y-3">
        <div class="rounded-lg border border-border p-3">
          <p class="text-xs font-medium text-muted-foreground">转换后的表达式</p>
          <pre class="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-2 font-mono text-[11px]">{{ conversion.expression }}</pre>
        </div>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="rounded-lg border border-border p-3 text-[11px]">
            <p class="font-medium">当前生效价格</p>
            <dl class="mt-2 space-y-1">
              <div v-for="[key, value] in previewRows" :key="key" class="flex justify-between gap-2">
                <dt class="truncate text-muted-foreground">{{ PRICING_FIELD_LABELS[key as keyof typeof PRICING_FIELD_LABELS] ?? key }}</dt>
                <dd class="font-mono">{{ formatPricingValue(key, value) }}</dd>
              </div>
            </dl>
          </div>
          <div class="rounded-lg border border-primary/30 bg-primary/5 p-3 text-[11px]">
            <p class="font-medium">转换后生效价格</p>
            <dl class="mt-2 space-y-1">
              <div v-for="[key, value] in Object.entries(conversion.effective ?? {})" :key="key" class="flex justify-between gap-2">
                <dt class="truncate text-muted-foreground">{{ PRICING_FIELD_LABELS[key as keyof typeof PRICING_FIELD_LABELS] ?? key }}</dt>
                <dd class="font-mono">{{ formatPricingValue(key, value) }}</dd>
              </div>
            </dl>
          </div>
        </div>
        <p class="text-[11px] text-muted-foreground">
          转换后表达式的预留与舍入规则将生效，有效单价保持不变，单次扣费可能略有差异。
        </p>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="conversionOpen = false; conversion = null">取消</AppButton>
        <AppButton :disabled="!conversion?.expression" @click="applyConversion">应用到草稿</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
