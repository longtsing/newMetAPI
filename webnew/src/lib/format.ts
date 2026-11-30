import dayjs from 'dayjs'
import {
  formatCurrencyFromUSD,
  formatLogQuota,
  formatQuotaWithCurrency,
  getCurrencyConfig,
} from '@/lib/currency'

export { formatLogQuota }

/** new-api 的额度换算基准：500000 quota = 1 美元（兼容旧引用；实际换算读 status 配置） */
export const QUOTA_PER_UNIT = 500_000

export function quotaToAmount(quota?: number | null): number {
  if (!quota || !Number.isFinite(quota)) return 0
  return quota / getCurrencyConfig().quotaPerUnit
}

/** 额度显示（随 /api/status 的 quota_display_type 与汇率动态变化） */
export function formatQuota(
  quota?: number | null,
  options: { sign?: boolean; compact?: boolean } = {}
) {
  return formatQuotaWithCurrency(quota, { compact: options.compact })
}

export { formatCurrencyFromUSD }


export function formatNumber(value?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0'
  return value.toLocaleString('zh-CN')
}

export function formatCompact(value?: number | null): string {
  if (!value) return '0'
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return String(value)
}

/** 后端时间戳可能是秒或毫秒 */
export function toDate(value?: number | string | null) {
  if (!value) return null
  const numeric = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof numeric === 'number') {
    return dayjs(numeric < 1_000_000_000_000 ? numeric * 1000 : numeric)
  }
  return dayjs(numeric)
}

export function formatDateTime(value?: number | string | null): string {
  const date = toDate(value)
  return date ? date.format('YYYY-MM-DD HH:mm:ss') : '—'
}

export function formatDate(value?: number | string | null): string {
  const date = toDate(value)
  return date ? date.format('YYYY-MM-DD') : '—'
}

export function formatRelative(value?: number | string | null): string {
  const date = toDate(value)
  if (!date) return '—'
  const diff = dayjs().diff(date, 'minute')
  if (diff < 1) return '刚刚'
  if (diff < 60) return `${diff} 分钟前`
  if (diff < 24 * 60) return `${Math.floor(diff / 60)} 小时前`
  if (diff < 30 * 24 * 60) return `${Math.floor(diff / (60 * 24))} 天前`
  return date.format('YYYY-MM-DD')
}

/** Token 过期时间：-1 表示永不过期 */
export function formatExpiry(expiredTime?: number | null): string {
  if (expiredTime === undefined || expiredTime === null) return '永不过期'
  if (expiredTime === -1 || expiredTime === 0) return '永不过期'
  return formatDateTime(expiredTime)
}

export function maskKey(key?: string | null): string {
  if (!key) return '—'
  if (key.length <= 12) return key
  return `${key.slice(0, 6)}••••••••${key.slice(-4)}`
}

export function formatMs(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function roleLabel(role?: number): string {
  if (role === undefined || role === null) return '用户'
  if (role >= 100) return '超级管理员'
  if (role >= 10) return '管理员'
  return '普通用户'
}

export function isAdminRole(role?: number | null): boolean {
  return typeof role === 'number' && role >= 10
}
