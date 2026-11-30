import type { NavItem } from '@/config/navigation'

export interface SidebarSectionConfig {
  enabled: boolean
  [module: string]: boolean
}

export type SidebarConfig = Record<string, SidebarSectionConfig>

const SECTION_KEYS: Record<string, string> = {
  chat: 'chat',
  general: 'console',
  personal: 'personal',
  admin: 'admin',
}

const MODULE_KEYS: Record<string, string> = {
  '/playground': 'playground',
  '/dashboard/overview': 'detail',
  '/dashboard/models': 'detail',
  '/dashboard/flow': 'detail',
  '/dashboard/users': 'detail',
  '/keys': 'token',
  '/usage-logs/common': 'log',
  '/usage-logs/drawing': 'midjourney',
  '/audit-logs': 'audit',
  '/task-logs': 'task',
  '/wallet': 'topup',
  '/profile': 'personal',
  '/security': 'security',
  '/channels': 'channel',
  '/models': 'models',
  '/users': 'user',
  '/redemption-codes': 'redemption',
  '/subscriptions': 'subscription',
  '/system-info': 'setting',
  '/system-settings': 'setting',
  '/task-plugins': 'setting',
  '/request-processing': 'setting',
}

export function defaultSidebarConfig(): SidebarConfig {
  return {
    chat: { enabled: true, playground: true },
    console: { enabled: true, detail: true, token: true, log: true, audit: true, midjourney: true, task: true },
    personal: { enabled: true, topup: true, personal: true, security: true },
    admin: { enabled: true, channel: true, models: true, redemption: true, user: true, setting: true, subscription: true },
  }
}

/** 剔除已移除的“聊天”模块开关，但保留分组与实验场开关。 */
function stripChatModule(value: unknown): SidebarConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const result = { ...(value as SidebarConfig) }
  if (result.chat && typeof result.chat === 'object') {
    result.chat = { ...result.chat }
    delete result.chat.chat
  }
  return result
}

export function parseSidebarConfig(raw: unknown): SidebarConfig {
  const fallback = defaultSidebarConfig()
  if (!raw) return fallback
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...fallback, ...(stripChatModule(raw) ?? {}) }
  }
  if (typeof raw !== 'string' || !raw.trim()) return fallback
  try {
    const parsed = JSON.parse(raw)
    const stripped = stripChatModule(parsed)
    return stripped ? { ...fallback, ...stripped } : fallback
  } catch {
    return fallback
  }
}

export function sidebarSectionKey(groupId: string): string {
  return SECTION_KEYS[groupId] ?? groupId
}

export function sidebarModuleKey(url?: string, groupId?: string): string {
  if (!url) return ''
  if (MODULE_KEYS[url]) return MODULE_KEYS[url]
  const prefix = Object.keys(MODULE_KEYS)
    .filter((key) => url.startsWith(key))
    .sort((a, b) => b.length - a.length)[0]
  return prefix ? MODULE_KEYS[prefix] : sidebarSectionKey(groupId ?? '')
}

export function isNavItemEnabled(config: SidebarConfig, groupId: string, item: NavItem): boolean {
  const sectionKey = sidebarSectionKey(groupId)
  const section = config[sectionKey]
  if (!section || section.enabled === false) return false
  const moduleKey = sidebarModuleKey(item.url, groupId)
  return !moduleKey || section[moduleKey] !== false
}
