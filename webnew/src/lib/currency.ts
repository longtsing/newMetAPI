/**
 * 统一货币/额度显示模块。
 *
 * 约定（与后端保持一致）：
 * - 系统内部金额一律以 USD 存储，额度单位 quota / quota_per_unit = USD。
 * - quota_display_type 决定展示方式：USD / CNY / TOKENS / CUSTOM。
 * - CNY 用 usd_exchange_rate（USD→CNY 真实汇率）；CUSTOM 用 custom_currency_exchange_rate。
 * - USD 模式汇率恒为 1；TOKENS 模式展示 quota 原始数量。
 * - 定价/账单使用 billing 系列函数：TOKENS 模式下强制退化为 USD。
 */
import { useSystemStore } from '@/stores/system'

export type CurrencyDisplayType = 'USD' | 'CNY' | 'TOKENS' | 'CUSTOM'

export interface CurrencyConfig {
  displayInCurrency: boolean
  quotaDisplayType: CurrencyDisplayType
  quotaPerUnit: number
  usdExchangeRate: number
  customCurrencySymbol: string
  customCurrencyExchangeRate: number
}

export const DEFAULT_CURRENCY_CONFIG: CurrencyConfig = {
  displayInCurrency: true,
  quotaDisplayType: 'USD',
  quotaPerUnit: 500_000,
  usdExchangeRate: 1,
  customCurrencySymbol: '¤',
  customCurrencyExchangeRate: 1,
}

export interface CurrencyFormatOptions {
  digitsLarge?: number
  digitsSmall?: number
  abbreviate?: boolean
  showSymbol?: boolean
  compact?: boolean
  locale?: Intl.LocalesArgument | undefined
}

type ResolvedOptions = Required<Omit<CurrencyFormatOptions, 'locale'>> & {
  locale: Intl.LocalesArgument | undefined
}

type MonetaryMeta =
  | { kind: 'currency'; symbol: string; currencyCode: string; exchangeRate: number }
  | { kind: 'custom'; symbol: string; exchangeRate: number }
type DisplayMeta = MonetaryMeta | { kind: 'tokens'; quotaPerUnit: number }

const DEFAULT_OPTIONS: ResolvedOptions = {
  digitsLarge: 2,
  digitsSmall: 4,
  abbreviate: true,
  showSymbol: true,
  compact: false,
  locale: undefined,
}

const VALID_TYPES: CurrencyDisplayType[] = ['USD', 'CNY', 'TOKENS', 'CUSTOM']

function positive(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

function parseType(value: unknown): CurrencyDisplayType {
  return typeof value === 'string' && VALID_TYPES.includes(value as CurrencyDisplayType)
    ? (value as CurrencyDisplayType)
    : 'USD'
}

function toNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

/**
 * 从 /api/status 读取并归一化货币配置。
 */
export function getCurrencyConfig(): CurrencyConfig {
  let status: Record<string, unknown> | null = null
  try {
    status = useSystemStore().status as unknown as Record<string, unknown> | null
  } catch {
    // store 尚未初始化时回退到默认值
  }
  const s = status ?? {}
  return {
    displayInCurrency: s.display_in_currency !== false,
    quotaDisplayType: parseType(s.quota_display_type),
    quotaPerUnit: positive(s.quota_per_unit, DEFAULT_CURRENCY_CONFIG.quotaPerUnit),
    usdExchangeRate: positive(s.usd_exchange_rate, DEFAULT_CURRENCY_CONFIG.usdExchangeRate),
    customCurrencySymbol:
      typeof s.custom_currency_symbol === 'string' && s.custom_currency_symbol.trim()
        ? s.custom_currency_symbol.trim()
        : DEFAULT_CURRENCY_CONFIG.customCurrencySymbol,
    customCurrencyExchangeRate: positive(
      s.custom_currency_exchange_rate,
      DEFAULT_CURRENCY_CONFIG.customCurrencyExchangeRate
    ),
    // display_in_currency=false 视为 tokens 模式
    ...(s.display_in_currency === false ? { quotaDisplayType: 'TOKENS' as CurrencyDisplayType } : {}),
  }
}

function getDisplayMeta(config: CurrencyConfig): DisplayMeta {
  switch (config.quotaDisplayType) {
    case 'CNY':
      return { kind: 'currency', symbol: '¥', currencyCode: 'CNY', exchangeRate: config.usdExchangeRate }
    case 'CUSTOM':
      return { kind: 'custom', symbol: config.customCurrencySymbol, exchangeRate: config.customCurrencyExchangeRate }
    case 'TOKENS':
      return { kind: 'tokens', quotaPerUnit: config.quotaPerUnit }
    case 'USD':
    default:
      return { kind: 'currency', symbol: '$', currencyCode: 'USD', exchangeRate: 1 }
  }
}

function getBillingDisplayMeta(config: CurrencyConfig): MonetaryMeta {
  const meta = getDisplayMeta(config)
  if (meta.kind === 'tokens') {
    return { kind: 'currency', symbol: '$', currencyCode: 'USD', exchangeRate: 1 }
  }
  return meta
}

function mergeOptions(options?: CurrencyFormatOptions): ResolvedOptions {
  if (!options) return DEFAULT_OPTIONS
  return {
    digitsLarge: options.digitsLarge ?? DEFAULT_OPTIONS.digitsLarge,
    digitsSmall: options.digitsSmall ?? DEFAULT_OPTIONS.digitsSmall,
    abbreviate: options.abbreviate ?? DEFAULT_OPTIONS.abbreviate,
    showSymbol: options.showSymbol ?? DEFAULT_OPTIONS.showSymbol,
    compact: options.compact ?? DEFAULT_OPTIONS.compact,
    locale: options.locale ?? DEFAULT_OPTIONS.locale,
  }
}

function getFractionDigits(value: number, digitsLarge: number, digitsSmall: number): number {
  return Math.abs(value) >= 1 ? digitsLarge : digitsSmall
}

function removeTrailingZeros(str: string): string {
  if (!str.includes('.')) return str
  return str.replace(/(\.[0-9]*?)0+$/, '$1').replace(/\.$/, '')
}

function formatNumberWithSuffix(
  value: number,
  digitsLarge: number,
  digitsSmall: number,
  abbreviate: boolean
): string {
  const abs = Math.abs(value)
  if (abbreviate && abs >= 1000) {
    return `${removeTrailingZeros((value / 1000).toFixed(1))}k`
  }
  const digits = getFractionDigits(value, digitsLarge, digitsSmall)
  return removeTrailingZeros(value.toFixed(digits))
}

function formatCurrencyValue(
  value: number,
  options: ResolvedOptions,
  meta: DisplayMeta
): string {
  if (meta.kind === 'tokens') {
    if (options.compact) {
      return new Intl.NumberFormat(options.locale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(value)
    }
    return formatNumberWithSuffix(value, options.digitsLarge, options.digitsSmall, options.abbreviate)
  }

  const digits = getFractionDigits(value, options.digitsLarge, options.digitsSmall)
  if (meta.kind === 'currency') {
    return new Intl.NumberFormat(options.locale, {
      style: options.showSymbol ? 'currency' : 'decimal',
      currency: meta.currencyCode,
      currencyDisplay: 'narrowSymbol',
      notation: options.compact ? 'compact' : 'standard',
      minimumFractionDigits: 0,
      maximumFractionDigits: options.compact ? 1 : digits,
    }).format(value)
  }

  const decimal = new Intl.NumberFormat(options.locale, {
    notation: options.compact ? 'compact' : 'standard',
    minimumFractionDigits: 0,
    maximumFractionDigits: options.compact ? 1 : digits,
  }).format(value)
  return options.showSymbol ? `${meta.symbol} ${decimal}` : decimal
}

/** USD 金额 → 当前展示货币（余额/额度场景）。 */
export function formatCurrencyFromUSD(
  amountUSD: number | null | undefined,
  options?: CurrencyFormatOptions
): string {
  if (amountUSD == null || Number.isNaN(amountUSD)) return '-'
  const config = getCurrencyConfig()
  const meta = getDisplayMeta(config)
  const merged = mergeOptions(options)
  if (meta.kind === 'tokens') {
    const tokens = amountUSD * config.quotaPerUnit
    if (merged.compact) {
      return new Intl.NumberFormat(merged.locale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(tokens)
    }
    return formatNumberWithSuffix(tokens, 0, merged.digitsSmall, merged.abbreviate)
  }
  // meta 已排除 tokens 分支，此处必为 currency/custom
  return formatCurrencyValue(amountUSD * meta.exchangeRate, merged, meta)
}

/** USD 金额 → 计费货币（模型定价/账单场景，TOKENS 模式强制退化为 USD）。 */
export function formatBillingCurrencyFromUSD(
  amountUSD: number | null | undefined,
  options?: CurrencyFormatOptions
): string {
  if (amountUSD == null || Number.isNaN(amountUSD)) return '-'
  const config = getCurrencyConfig()
  const meta = getBillingDisplayMeta(config)
  return formatCurrencyValue(amountUSD * meta.exchangeRate, mergeOptions(options), meta)
}

/** 原始额度单位 → 展示货币（quota / quota_per_unit → USD → 展示）。 */
export function formatQuotaWithCurrency(
  quota: number | null | undefined,
  options?: CurrencyFormatOptions
): string {
  if (quota == null || Number.isNaN(quota)) return '-'
  const { quotaPerUnit } = getCurrencyConfig()
  return formatCurrencyFromUSD(quota / quotaPerUnit, options)
}

/** 高精度日志额度显示（4/6 位，不缩写）。 */
export function formatLogQuota(quota: number | null | undefined): string {
  return formatQuotaWithCurrency(quota, { digitsLarge: 4, digitsSmall: 6, abbreviate: false })
}

/** 展示金额 → 原始额度单位（表单输入反向换算）。TOKENS 模式输入即额度。 */
export function parseQuotaFromDisplay(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  const config = getCurrencyConfig()
  if (config.quotaDisplayType === 'TOKENS') return Math.round(amount)
  return Math.round((amount / config.usdExchangeRate) * config.quotaPerUnit)
}

/** 原始额度单位 → 展示金额（表单回填）。 */
export function quotaUnitsToDisplay(units: number): number {
  if (!Number.isFinite(units)) return 0
  const config = getCurrencyConfig()
  if (config.quotaDisplayType === 'TOKENS') return units
  return (units / config.quotaPerUnit) * config.usdExchangeRate
}

/** 当前展示货币的符号（USD→$ / CNY→¥ / CUSTOM→自定义 / TOKENS→Tokens）。 */
export function currencySymbol(): string {
  const config = getCurrencyConfig()
  const meta = getDisplayMeta(config)
  if (meta.kind === 'tokens') return 'Tokens'
  return meta.symbol
}

/** 当前展示货币标签（USD/CNY/Tokens/自定义符号）。 */
export function getCurrencyLabel(): string {
  const config = getCurrencyConfig()
  const meta = getDisplayMeta(config)
  if (meta.kind === 'tokens') return 'Tokens'
  switch (config.quotaDisplayType) {
    case 'CNY':
      return 'CNY'
    case 'CUSTOM':
      return meta.kind === 'custom' ? meta.symbol : 'Custom'
    default:
      return 'USD'
  }
}

export function isCurrencyDisplayEnabled(): boolean {
  return getCurrencyConfig().quotaDisplayType !== 'TOKENS'
}

/**
 * 已是展示货币的金额，只加符号不做汇率换算（避免双重换算）。
 * 用于充值档位、表单预览等"用户输入的就是本币"的场景。
 */
export function formatLocalCurrencyAmount(
  amount: number | null | undefined,
  options?: CurrencyFormatOptions
): string {
  if (amount == null || Number.isNaN(amount)) return '-'
  const config = getCurrencyConfig()
  const meta = getDisplayMeta(config)
  const merged = mergeOptions(options)
  if (meta.kind === 'tokens') {
    return formatNumberWithSuffix(amount, merged.digitsLarge, merged.digitsSmall, merged.abbreviate)
  }
  return formatCurrencyValue(amount, merged, meta)
}
