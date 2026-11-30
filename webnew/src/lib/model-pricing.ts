/**
 * 模型定价共享类型与逻辑。
 *
 * 数据模型约定：
 * - 后端 `/api/option/model_pricing` 返回的 `options` 是一组「模型名 → 值」的 JSON 字符串映射。
 * - 草稿始终以这组 options 字符串为准，可视化编辑与 JSON 编辑都写回这里。
 * - 保存时按模型 diff 生成 changes，携带每个模型的 `expected_version` 做乐观锁。
 */
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'

/** 插件计费表达式在 options 中的前缀，完整键为 `plugin::model`。 */
export const PLUGIN_EXPR_KEY = 'billing_setting.plugin_billing_expr'
export const DEFAULT_TOKEN_BILLING_EXPR = 'tier("base", p * 0 + c * 0)'

export const PRICING_KEYS = [
  'ModelPrice',
  'ModelRatio',
  'CompletionRatio',
  'CacheRatio',
  'CreateCacheRatio',
  'ImageRatio',
  'AudioRatio',
  'AudioCompletionRatio',
  'billing_setting.billing_mode',
  'billing_setting.billing_expr',
  'billing_setting.plugin_billing_expr',
] as const

export type PricingKey = (typeof PRICING_KEYS)[number]

export type PricingValues = Partial<
  Record<
    Exclude<PricingKey, 'billing_setting.plugin_billing_expr'>,
    string | number
  >
> & {
  'billing_setting.plugin_billing_expr'?: Record<string, string>
}

export type PricingOptions = Record<PricingKey, string>

/** 计费车道，保留旧模式用于表达式转换。 */
export type PricingMode = 'tiered_expr' | 'per-token' | 'per-request'

/** 上游插件为模型声明的计费变体。 */
export interface PluginVariant {
  plugin_key: string
  plugin_name: string
  icon?: string
  usage_schema?: Record<string, unknown>
  usage_examples?: unknown[]
  configured: string
  effective: string
  compatible: boolean
  /** 该插件同时也转发此模型：仅按次或 u() 表达式才能为其计费。 */
  relay?: boolean
  stale?: boolean
}

/** 网关汇总的定价问题：未配置 / 不兼容 / 插件已下线。 */
export interface PricingIssue {
  model_name: string
  plugin_key: string
  plugin_name: string
  reason: 'unconfigured' | 'incompatible' | 'stale'
}

export const PRICING_ISSUE_LABELS: Record<PricingIssue['reason'], string> = {
  unconfigured: '未配置价格',
  incompatible: '表达式不兼容',
  stale: '插件不再提供该模型',
}

export interface LegacyBillingDetails {
  audio_input_price?: number
  audio_output_price?: number
  audio_text_branches?: boolean
  image_count?: boolean
  request_rules?: { condition: string; multiplier: number }[]
}

/** `/api/option/model_pricing/convert` 的响应。 */
export interface PricingConversionPreview {
  expression?: string
  unsupported_reason?: string
  effective?: PricingValues
  cache_write_mode?: string
  billing_details?: LegacyBillingDetails
}

/** `/api/option/model_pricing/preview` 的响应。 */
export interface PricingEffectivePreview {
  effective: PricingValues
  cache_write_mode?: string
  billing_details?: LegacyBillingDetails
}

export const PRICING_FIELD_LABELS: Record<PricingKey, string> = {
  ModelPrice: '按次价格（USD）',
  ModelRatio: '模型倍率',
  CompletionRatio: '补全倍率',
  CacheRatio: '缓存命中倍率',
  CreateCacheRatio: '缓存写入倍率',
  ImageRatio: '图片倍率',
  AudioRatio: '音频输入倍率',
  AudioCompletionRatio: '音频输出倍率',
  'billing_setting.billing_mode': '计费模式',
  'billing_setting.billing_expr': '计费表达式',
  'billing_setting.plugin_billing_expr': '插件计费表达式',
}

export const PRICING_NUMERIC_KEYS: PricingKey[] = [
  'ModelPrice',
  'ModelRatio',
  'CompletionRatio',
  'CacheRatio',
  'CreateCacheRatio',
  'ImageRatio',
  'AudioRatio',
  'AudioCompletionRatio',
]

export interface PricingEntry {
  model_name: string
  version: string
  configured: PricingValues
  effective: PricingValues
  plugin_variants?: PluginVariant[]
  usage_schema?: Record<string, unknown>
}

export interface ModelPricingConfig {
  entries: PricingEntry[]
  options: PricingOptions
  empty_version: string
}

export interface ModelPricingChange {
  model_name: string
  expected_version: string
  pricing: PricingValues
  reset?: boolean
}

/** 价格变更确认弹窗中的单行数据 */
export interface PriceChangeView {
  model_name: string
  before: PricingValues
  after: PricingValues
}

/** `/api/pricing` 返回的模型展示信息 */
export interface PricingItem {
  model_name: string
  model_ratio?: number
  completion_ratio?: number
  model_price?: number
  billing_mode?: string
  billing_expr?: string
  [key: string]: unknown
}

export interface JsonValidationResult {
  valid: boolean
  value?: Record<string, unknown>
  error?: string
}

export function emptyOptions(): PricingOptions {
  return Object.fromEntries(PRICING_KEYS.map((key) => [key, '{}'])) as PricingOptions
}

export function normalizeOptions(
  raw?: Partial<Record<string, unknown>> | Record<string, unknown> | null
): PricingOptions {
  const options = emptyOptions()
  if (!raw || typeof raw !== 'object') return options
  for (const key of PRICING_KEYS) {
    const value = raw[key]
    if (typeof value === 'string') options[key] = value
    else if (value !== undefined && value !== null) options[key] = JSON.stringify(value)
  }
  return options
}

/** 拆分 `plugin::model` 形式的插件计费表达式键。 */
export function splitPluginExprKey(key: string): [string, string] | null {
  const at = key.indexOf('::')
  if (at < 1) return null
  const plugin = key.slice(0, at)
  const model = key.slice(at + 2)
  if (!/^[a-z0-9][a-z0-9_-]{0,29}$/.test(plugin) || !model.trim()) return null
  return [plugin, model]
}

/** 稳定序列化，避免键顺序变化被误判为改动。 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const object = value as Record<string, unknown>
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`)
    .join(',')}}`
}

export function safeParseMap(text: string | undefined): Record<string, unknown> {
  if (!text) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // 草稿中可能存在用户尚未输入完的 JSON，读取时按空处理。
  }
  return {}
}

/** 从表单字段（含 BillingMode/BillingExpr 等别名）构造 options。 */
export function pricingOptions(
  values: Record<string, string | number | boolean | undefined>
): PricingOptions {
  return Object.fromEntries(
    PRICING_KEYS.map((key) => {
      let value: string | number | boolean | undefined = values[key]
      if (key === 'billing_setting.billing_mode') value = values.BillingMode ?? value
      if (key === 'billing_setting.billing_expr') value = values.BillingExpr ?? value
      if (key === 'billing_setting.plugin_billing_expr') {
        value = values.PluginBillingExpr ?? value
      }
      return [key, typeof value === 'string' ? value : '{}']
    })
  ) as PricingOptions
}

/** 把 options 展开成「模型名 → 定价字段」映射。 */
export function pricingValuesByModel(
  options: PricingOptions
): Map<string, PricingValues> {
  const models = new Map<string, PricingValues>()
  for (const key of PRICING_KEYS) {
    const map = safeParseMap(options[key])
    for (const [name, value] of Object.entries(map)) {
      if (typeof value !== 'string' && typeof value !== 'number') continue
      if (key === PLUGIN_EXPR_KEY) {
        const parts = splitPluginExprKey(name)
        if (!parts) continue
        const [plugin, modelName] = parts
        const values = models.get(modelName) ?? {}
        values[key] = { ...(values[key] ?? {}), [plugin]: String(value) }
        models.set(modelName, values)
        continue
      }
      const values = models.get(name) ?? {}
      values[key] = value
      models.set(name, values)
    }
  }
  return models
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  return stableStringify(a) === stableStringify(b)
}

/**
 * 把若干模型的定价写入 options。
 * 仅修改 `values` 中显式提供的字段，其它字段与其它模型保持不变。
 */
export function applyPricingValues(
  options: PricingOptions,
  values: PricingValues,
  names: string[]
): PricingOptions {
  return Object.fromEntries(
    PRICING_KEYS.map((key) => {
      const map = safeParseMap(options[key])
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return [key, JSON.stringify(map)]
      }
      const next = values[key]
      if (key === PLUGIN_EXPR_KEY) {
        // 插件表达式的存储键是 `plugin::model`，不是模型名本身。
        // 写入前先移除该模型的所有旧变体，避免插件下线后残留失效价格。
        for (const name of names) {
          for (const variant of Object.keys(map)) {
            if (splitPluginExprKey(variant)?.[1] === name) delete map[variant]
          }
          if (next && typeof next === 'object') {
            for (const [plugin, expression] of Object.entries(next as Record<string, string>)) {
              if (typeof expression === 'string' && expression.trim()) {
                map[`${plugin}::${name}`] = expression
              }
            }
          }
        }
        return [key, JSON.stringify(map, null, 2)]
      }
      for (const name of names) {
        if (next === undefined || next === null || next === '') delete map[name]
        else map[name] = next
      }
      return [key, JSON.stringify(map, null, 2)]
    })
  ) as PricingOptions
}

/** 依据前后草稿生成需要 PATCH 的 changes（含乐观锁版本）。 */
export function buildPricingChanges(
  snapshot: ModelPricingConfig,
  before: PricingOptions,
  after: PricingOptions
): ModelPricingChange[] {
  const previous = pricingValuesByModel(before)
  const next = pricingValuesByModel(after)
  const entries = new Map(snapshot.entries.map((entry) => [entry.model_name, entry]))
  const changes: ModelPricingChange[] = []
  const names = new Set([...previous.keys(), ...next.keys()])
  for (const name of names) {
    const oldValues = previous.get(name) ?? {}
    const newValues = next.get(name) ?? {}
    const dirty = PRICING_KEYS.filter((key) => !valuesEqual(oldValues[key], newValues[key]))
    if (!dirty.length) continue
    const entry = entries.get(name)
    const pricing: PricingValues = { ...(entry?.configured ?? {}) }
    for (const key of dirty) {
      delete pricing[key]
      if (newValues[key] !== undefined) {
        Object.assign(pricing, { [key]: newValues[key] })
      }
    }
    changes.push({
      model_name: name,
      expected_version: entry?.version ?? snapshot.empty_version ?? '',
      pricing,
    })
  }
  return changes.sort((a, b) => a.model_name.localeCompare(b.model_name))
}

/** 价格是否被设置（倍率/按次价格/表达式任一存在即视为已设置）。 */
/** 以字符串键读取定价字段（PricingValues 含插件表达式特例，直接索引不安全）。 */
export function getPricingValue(values: PricingValues | undefined, key: string): unknown {
  if (!values) return undefined
  return (values as Record<string, unknown>)[key]
}

export function isPricingConfigured(values?: PricingValues): boolean {
  if (!values) return false
  if (values['billing_setting.billing_mode'] === 'tiered_expr') return true
  const price = values.ModelPrice
  const ratio = values.ModelRatio
  const present = (v: string | number | undefined) =>
    v !== undefined && v !== '' && Number.isFinite(Number(v))
  return present(price) || present(ratio)
}

export interface JsonShapeOptions {
  /** 要求所有值都是有限的非负数字 */
  numericValues?: boolean
  /** 自定义值校验，返回错误信息或 null */
  valuePredicate?: (value: unknown, key: string) => string | null
}

/** JSON 校验：语法 + 结构 + 数值，尽量给出可定位的错误信息。 */
export function validateJsonObject(
  text: string,
  options: JsonShapeOptions = {}
): JsonValidationResult {
  if (!text.trim()) return { valid: false, error: '内容不能为空' }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'JSON 语法错误'
    const positionMatch = /position\s+(\d+)/i.exec(message)
    let location = ''
    if (positionMatch) {
      const position = Number(positionMatch[1])
      const before = text.slice(0, position)
      const line = before.split('\n').length
      const column = position - before.lastIndexOf('\n')
      location = `（第 ${line} 行，第 ${column} 列）`
    }
    return { valid: false, error: `JSON 语法错误${location}：${message}` }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, error: 'JSON 结构错误：顶层必须是对象（键为名称，值为数字或字符串）' }
  }
  const object = parsed as Record<string, unknown>
  for (const [key, value] of Object.entries(object)) {
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0) {
        return { valid: false, error: `键「${key}」的值必须是有限的非负数字` }
      }
    } else if (typeof value === 'string') {
      if (options.numericValues) {
        return { valid: false, error: `键「${key}」的值必须是数字，不能是字符串` }
      }
    } else {
      return {
        valid: false,
        error: `JSON 结构错误：键「${key}」的值必须是数字或字符串，不能是 ${Array.isArray(value) ? '数组' : value === null ? 'null' : typeof value}`,
      }
    }
    if (options.valuePredicate) {
      const error = options.valuePredicate(value, key)
      if (error) return { valid: false, error: `键「${key}」：${error}` }
    }
  }
  return { valid: true, value: object }
}

/** 格式化 JSON；失败时返回原文本与错误。 */
export function formatJsonText(text: string): { text: string; error?: string } {
  const result = validateJsonObject(text)
  if (!result.valid || !result.value) return { text, error: result.error }
  return { text: JSON.stringify(result.value, null, 2) }
}

/** 模型定价字段的展示：价格走统一货币模块，倍率以乘法展示。 */
export function formatPricingValue(key: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (key === 'ModelPrice' || key === 'model_price') {
    const amount = Number(value)
    return Number.isFinite(amount)
      ? formatBillingCurrencyFromUSD(amount, { digitsLarge: 4, digitsSmall: 4, abbreviate: false })
      : String(value)
  }
  if (key.includes('expr')) return String(value)
  const number = Number(value)
  if (!Number.isFinite(number)) return String(value)
  return `×${number}`
}

/** 由值推导当前计费车道。 */
export function pricingModeOf(values?: PricingValues): PricingMode {
  if (values?.['billing_setting.billing_mode'] === 'tiered_expr') return 'tiered_expr'
  if (values?.ModelPrice !== undefined && values?.ModelPrice !== '') return 'per-request'
  return 'per-token'
}

/** 合并计费表达式与请求规则。 */
export function combineBillingExpr(base: string, rules: string): string {
  const expression = (base ?? '').trim()
  const requestRules = (rules ?? '').trim()
  if (!expression) return ''
  if (!requestRules) return expression
  return `(${expression}) * ${requestRules}`
}

/** 读取某个模型的插件计费表达式（草稿值是「插件 → 表达式」）。 */
export function pluginExpressionsOf(values?: PricingValues): Record<string, string> {
  const expressions = values?.[PLUGIN_EXPR_KEY]
  if (!expressions || typeof expressions !== 'object') return {}
  return Object.fromEntries(
    Object.entries(expressions as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
}

/** 用一组插件表达式替换某模型的旧表达式（options 存储键为 plugin::model）。 */
export function applyPluginExpressions(
  options: PricingOptions,
  model: string,
  expressions: Record<string, string>
): PricingOptions {
  return applyPricingValues(options, { [PLUGIN_EXPR_KEY]: expressions }, [model])
}

/** 将数值/表达式草稿转换为可传给 convert / preview 接口的 pricing。 */
export function pricingForPreview(
  values: PricingValues,
  mode: PricingMode,
  billingExpr = '',
  requestRuleExpr = ''
): PricingValues {
  const result: PricingValues = { ...values }
  if (mode === 'tiered_expr') {
    result['billing_setting.billing_mode'] = 'tiered_expr'
    result['billing_setting.billing_expr'] = combineBillingExpr(billingExpr, requestRuleExpr)
  } else {
    result['billing_setting.billing_mode'] = 'ratio'
    delete result['billing_setting.billing_expr']
  }
  return result
}

/** 网关报告的定价问题（未配置 / 不兼容 / 插件已下线）。 */
export async function fetchPricingIssues(): Promise<PricingIssue[]> {
  const res = await api.get<{ success?: boolean; data?: PricingIssue[] }>(
    '/api/option/model_pricing/issues'
  )
  return Array.isArray(res.data) ? res.data : []
}

/** 预览把旧计费字段转换成表达式的结果；unsupported_reason 表示无法转换。 */
export async function previewPricingConversion(
  modelName: string,
  pricing: PricingValues
): Promise<PricingConversionPreview> {
  const res = await api.post<{ success?: boolean; data?: PricingConversionPreview }>(
    '/api/option/model_pricing/convert',
    { model_name: modelName, pricing }
  )
  return res.data ?? {}
}

/** 预览一组草稿实际生效的价格。 */
export async function previewPricingEffective(
  modelName: string,
  pricing: PricingValues
): Promise<PricingEffectivePreview> {
  const res = await api.post<{ success?: boolean; data?: PricingEffectivePreview }>(
    '/api/option/model_pricing/preview',
    { model_name: modelName, pricing }
  )
  return (
    res.data ?? {
      effective: {},
    }
  )
}

/** 上游同步抓取到的「字段 → 值」。 */
export type SyncValues = Record<string, string | number>

export type SyncAdjustMode = 'keep' | 'multiply' | 'divide'

/**
 * 对上游价格做批量汇率换算，只调整基础价格字段：
 * 有 model_price 时调整它，否则调整 model_ratio；其余倍率字段保持上游原值。
 * 表达式价格无法安全自动换算，调用方应在冲突确认中提示人工核对。
 */
export function adjustSyncValues(
  values: SyncValues,
  mode: SyncAdjustMode,
  rate: number
): { values?: SyncValues; error?: string } {
  if (mode === 'keep') return { values }
  if (!Number.isFinite(rate) || rate <= 0) {
    return { error: '请输入有效的汇率（大于 0 的有限数字）' }
  }
  const field = typeof values.model_price === 'number' ? 'model_price' : 'model_ratio'
  const amount = values[field]
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return { error: '上游未提供可换算的价格' }
  }
  const price = mode === 'divide' ? amount / rate : amount * rate
  if (!Number.isFinite(price) || price < 0 || (amount > 0 && price === 0)) {
    return { error: '换算后的价格超出支持范围' }
  }
  return { values: { ...values, [field]: price } }
}

/** 从插件变体推断单个变体的状态标签。 */
export function variantStatus(variant: PluginVariant): string {
  if (variant.stale) return '已下线'
  if (!variant.compatible) return '不兼容'
  if (variant.configured && variant.configured !== variant.effective) return '单独配置'
  if (variant.relay) return '转发'
  return '继承'
}
