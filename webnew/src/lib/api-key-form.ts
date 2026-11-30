export interface QuotaDisplayConfig {
  /** 后端 status 的 quota_display_type：USD / CNY / TOKENS / CUSTOM */
  displayType?: string
  displayInCurrency?: boolean
  exchangeRate?: number
  quotaPerUnit?: number
  symbol?: string
  /** CUSTOM 模式汇率（custom_currency_exchange_rate） */
  customExchangeRate?: number
}

export interface ApiKeyFormValues {
  name: string
  group: string
  autoGroupsMode: 'inherit' | 'custom'
  autoGroups: string[]
  crossGroupRetry: boolean
  expiredTime: Date | null
  /** 新建时一次创建的数量 */
  tokenCount: number
  /** 展示单位下的额度数值（美元或本币） */
  remainQuotaDisplay: number
  unlimitedQuota: boolean
  modelLimits: string[]
  allowIps: string
  allowUserQuotaQuery: boolean
}

export interface ApiKeyPayload {
  name: string
  remain_quota: number
  expired_time: number
  unlimited_quota: boolean
  model_limits_enabled: boolean
  model_limits: string
  allow_ips: string
  allow_user_quota_query: boolean
  group: string
  auto_groups: string[]
  cross_group_retry: boolean
}

export interface ApiKeyRecord {
  id: number
  name: string
  key?: string
  status: number
  remain_quota: number
  used_quota?: number
  unlimited_quota: boolean
  expired_time: number
  created_time?: number
  accessed_time?: number
  group?: string | null
  auto_groups?: string[] | null
  cross_group_retry?: boolean | number
  model_limits_enabled?: boolean
  model_limits?: string | null
  allow_ips?: string | null
  allow_user_quota_query?: boolean
}

function isTokenMode(config: QuotaDisplayConfig): boolean {
  // 后端返回大写 TOKENS；兼容 display_in_currency=false 的旧行为
  return config.displayType?.toUpperCase() === 'TOKENS' || config.displayInCurrency === false
}

function effectiveRate(config: QuotaDisplayConfig): number {
  if (config.displayType?.toUpperCase() === 'CUSTOM') {
    return config.customExchangeRate && config.customExchangeRate > 0 ? config.customExchangeRate : 1
  }
  return config.exchangeRate && config.exchangeRate > 0 ? config.exchangeRate : 1
}

/** 从美元额度解析出内部 quota，支持 TOKENS/CUSTOM 两种计量模式。 */
export function parseQuotaFromDisplay(amount: number, config: QuotaDisplayConfig = {}): number {
  if (!Number.isFinite(amount)) return 0
  if (isTokenMode(config)) return Math.round(amount)
  const quotaPerUnit = config.quotaPerUnit && config.quotaPerUnit > 0 ? config.quotaPerUnit : 500_000
  return Math.round((amount / effectiveRate(config)) * quotaPerUnit)
}

/** parseQuotaFromDisplay 的逆运算。 */
export function quotaUnitsToDisplay(units: number, config: QuotaDisplayConfig = {}): number {
  if (!Number.isFinite(units)) return 0
  if (isTokenMode(config)) return units
  const quotaPerUnit = config.quotaPerUnit && config.quotaPerUnit > 0 ? config.quotaPerUnit : 500_000
  return (units / quotaPerUnit) * effectiveRate(config)
}

export function quotaUnitLabel(config: QuotaDisplayConfig = {}): string {
  if (isTokenMode(config)) return 'Tokens'
  if (config.displayType === 'CNY') return '¥'
  if (config.displayType === 'USD') return '$'
  return config.symbol || '¤'
}

export function defaultFormValues(defaultUseAutoGroup = false): ApiKeyFormValues {
  return {
    name: '',
    group: defaultUseAutoGroup ? 'auto' : 'default',
    autoGroupsMode: 'inherit',
    autoGroups: [],
    crossGroupRetry: defaultUseAutoGroup,
    expiredTime: null,
    tokenCount: 1,
    remainQuotaDisplay: 10,
    unlimitedQuota: true,
    modelLimits: [],
    allowIps: '',
    allowUserQuotaQuery: true,
  }
}

export function toPayload(data: ApiKeyFormValues, config: QuotaDisplayConfig = {}): ApiKeyPayload {
  return {
    name: data.name,
    remain_quota: data.unlimitedQuota ? 0 : parseQuotaFromDisplay(data.remainQuotaDisplay || 0, config),
    expired_time: data.expiredTime ? Math.floor(data.expiredTime.getTime() / 1000) : -1,
    unlimited_quota: data.unlimitedQuota,
    model_limits_enabled: data.modelLimits.length > 0,
    model_limits: data.modelLimits.join(','),
    allow_ips: data.allowIps || '',
    allow_user_quota_query: data.allowUserQuotaQuery,
    group: data.group || 'default',
    auto_groups: data.group === 'auto' && data.autoGroupsMode === 'custom' ? data.autoGroups : [],
    cross_group_retry: data.group === 'auto' ? !!data.crossGroupRetry : false,
  }
}

export function fromRecord(
  record: ApiKeyRecord,
  availableAutoGroups: string[] = [],
  maxAutoGroups = 5,
  config: QuotaDisplayConfig = {}
): ApiKeyFormValues {
  const available = new Set(availableAutoGroups)
  const stored = record.auto_groups ?? []
  const autoGroups = stored.filter((group) => available.has(group)).slice(0, Math.max(0, maxAutoGroups))
  return {
    name: record.name,
    group: record.group || 'default',
    autoGroupsMode: stored.length > 0 ? 'custom' : 'inherit',
    autoGroups,
    crossGroupRetry: record.cross_group_retry === true || record.cross_group_retry === 1,
    expiredTime: record.expired_time > 0 ? new Date(record.expired_time * 1000) : null,
    tokenCount: 1,
    remainQuotaDisplay: record.unlimited_quota ? 0 : quotaUnitsToDisplay(record.remain_quota, config),
    unlimitedQuota: !!record.unlimited_quota,
    modelLimits: record.model_limits ? record.model_limits.split(',').filter(Boolean) : [],
    allowIps: record.allow_ips || '',
    allowUserQuotaQuery: record.allow_user_quota_query !== false,
  }
}

/** 后端 status 的 default_use_auto_group 控制新建分组默认值。 */
export function buildQuotaConfig(status: Record<string, unknown> | null | undefined): QuotaDisplayConfig {
  if (!status) return {}
  const readNumber = (key: string): number | undefined => {
    const value = status[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
    return undefined
  }
  return {
    displayType: typeof status.quota_display_type === 'string' ? status.quota_display_type : undefined,
    displayInCurrency: status.display_in_currency !== false,
    exchangeRate: readNumber('usd_exchange_rate'),
    quotaPerUnit: readNumber('quota_per_unit'),
    symbol: typeof status.custom_currency_symbol === 'string' ? status.custom_currency_symbol : undefined,
    customExchangeRate: readNumber('custom_currency_exchange_rate'),
  }
}
