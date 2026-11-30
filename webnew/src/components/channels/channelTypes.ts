import type { AuthUser } from '@/lib/api'
import type { ChannelItem } from '@/types/channel'

/** 角色常量。 */
export const ROLE_ADMIN = 10
export const ROLE_SUPER_ADMIN = 100

export const CHANNEL_TYPE_OLLAMA = 4
export const CHANNEL_TYPE_NEW_API = 60
export const CHANNEL_TYPE_TASK_PLUGIN = 61
export const CHANNEL_TYPE_VLLM = 62
export const CHANNEL_TYPE_SGLANG = 63
export const CHANNEL_TYPE_ADVANCED_CUSTOM = 58
export const CHANNEL_TYPE_CODEX = 57

export const CHANNEL_STATUS = {
  ENABLED: 1,
  MANUAL_DISABLED: 2,
  AUTO_DISABLED: 3,
} as const

export const HTTP_PROTOCOL_HTTP1 = 'http1'

/** 支持从上游拉取模型列表的渠道类型。 */
export const MODEL_FETCHABLE_TYPES = new Set([
  1, 4, 14, 17, 20, 23, 24, 25, 26, 27, 31, 34, 35, 40, 42, 43, 47, 48, 57,
  58, 59, 60, CHANNEL_TYPE_VLLM, CHANNEL_TYPE_SGLANG,
])

export const FIELD_PASSTHROUGH_TYPES = new Set([
  1, 14, 57, 58, 59, CHANNEL_TYPE_NEW_API, CHANNEL_TYPE_TASK_PLUGIN,
  CHANNEL_TYPE_VLLM, CHANNEL_TYPE_SGLANG,
])

export const OPENAI_FIELD_PASSTHROUGH_TYPES = new Set([
  1, 57, 58, 59, CHANNEL_TYPE_NEW_API, CHANNEL_TYPE_TASK_PLUGIN,
  CHANNEL_TYPE_VLLM, CHANNEL_TYPE_SGLANG,
])

export const CLAUDE_FIELD_PASSTHROUGH_TYPES = new Set([
  14, 58, 59, CHANNEL_TYPE_NEW_API, CHANNEL_TYPE_TASK_PLUGIN,
  CHANNEL_TYPE_VLLM, CHANNEL_TYPE_SGLANG,
])

export interface ChannelInfo {
  is_multi_key?: boolean
  multi_key_size?: number
  multi_key_status_list?: Record<string, number>
  multi_key_disabled_reason?: Record<string, string>
  multi_key_disabled_time?: Record<string, number>
  multi_key_polling_index?: number
  multi_key_mode?: 'random' | 'polling'
}

export interface BalanceWindow {
  name: string | Record<string, string>
  used: number
  limit: number
  unit?: string | null
  resetAt?: number | null
}

export interface BalanceResult {
  amount?: number | null
  currency?: string | null
  unlimited?: boolean | null
  windows?: BalanceWindow[] | null
  error?: string | null
}

export interface BalanceDetail extends BalanceResult {
  keys?: Record<string, BalanceResult> | null
}

export interface KeyStatus {
  index: number
  status: number
  disabled_time?: number
  reason?: string
  key_preview?: string
}

export interface MultiKeyStatusData {
  keys: KeyStatus[]
  total: number
  page: number
  page_size: number
  total_pages: number
  enabled_count: number
  manual_disabled_count: number
  auto_disabled_count: number
}

export interface InferenceStatus {
  [key: string]: unknown
}

/** 读取渠道 channel_info（ChannelItem 的索引签名为 unknown）。 */
export function channelInfo(row: ChannelItem): ChannelInfo {
  return (row.channel_info ?? {}) as ChannelInfo
}

export function balanceDetail(row: ChannelItem): BalanceDetail | null {
  return (row.balance_detail as BalanceDetail | null | undefined) ?? null
}

export function parseChannelSettings(setting: string | null | undefined): Record<string, unknown> {
  if (!setting) return {}
  try {
    const parsed = JSON.parse(setting)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export function isMultiKeyChannel(row: ChannelItem): boolean {
  return channelInfo(row).is_multi_key === true
}

export function isChannelEnabled(row: ChannelItem): boolean {
  return row.status === CHANNEL_STATUS.ENABLED
}

export function isInferenceChannel(row: ChannelItem): boolean {
  return row.type === CHANNEL_TYPE_VLLM || row.type === CHANNEL_TYPE_SGLANG
}

export function isModelFetchable(row: ChannelItem): boolean {
  return MODEL_FETCHABLE_TYPES.has(row.type)
}

/** 余额查询：内置类型始终可查；插件渠道按设置中的 task_plugin_key 处理。
 *  当前项目无插件权限目录，保守起见一律允许，由后端给出最终判定。 */
export function isBalanceQueryable(row: ChannelItem): boolean {
  return true
}

export function parseModelsList(models: string | null | undefined): string[] {
  return String(models || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
}

export function parseGroupsList(groups: string | null | undefined): string[] {
  return String(groups || 'default')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean)
}

export type AdminPermissionMatrix = Record<string, Record<string, boolean>>

function readAdminPermissions(user: AuthUser | null | undefined): AdminPermissionMatrix | null {
  if (!user) return null
  const nested = user.permissions?.admin_permissions
  const direct = user['admin_permissions']
  const raw = nested ?? direct
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw as AdminPermissionMatrix
}

/** 权限判定：超管直通，管理员按资源/动作矩阵判定。 */
export function hasAdminPermission(
  user: AuthUser | null | undefined,
  resource: string,
  action: string
): boolean {
  if (!user) return false
  if ((user.role ?? 0) >= ROLE_SUPER_ADMIN) return true
  return readAdminPermissions(user)?.[resource]?.[action] === true
}

export function canEditSensitive(user: AuthUser | null | undefined): boolean {
  return hasAdminPermission(user, 'channel', 'sensitive_write')
}

export function canOperateChannel(user: AuthUser | null | undefined): boolean {
  return hasAdminPermission(user, 'channel', 'operate')
}

export function canBindTaskPlugin(user: AuthUser | null | undefined): boolean {
  return hasAdminPermission(user, 'task_plugin', 'bind')
}

export function canRevealChannelKey(user: AuthUser | null | undefined): boolean {
  return (user?.role ?? 0) >= ROLE_SUPER_ADMIN
}
