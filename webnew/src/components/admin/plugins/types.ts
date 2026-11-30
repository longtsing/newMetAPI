import type { RequestPluginConfigSchema } from './request-plugin-schema'

export type RequestPluginScope = {
  models: string[]
  channel_types: number[]
}

export type RequestPluginInstance = {
  id: string
  name: string
  plugin: string
  enabled: boolean
  global: boolean
  groups: string[]
  models: string[]
  config: Record<string, unknown>
  plugin_scope?: RequestPluginScope | null
}

export type TaskPluginOption = {
  key: string
  name: string
  transform?: boolean
  description?: string | Record<string, string> | null
  icon?: string
  hasIcon?: boolean
  configSchema?: RequestPluginConfigSchema
  scope?: { models?: string[] | null; channelTypes?: number[] | null } | null
}

export type RequestPluginDryRunResult = {
  rejected: { code: string; message: string; instance: string } | null
  failed: { instance: string; error: string } | null
  steps: Array<{
    instance: string
    name: string
    plugin: string
    stage: string
    action: string
    effects: number
    findings?: Array<{ rule: string; category?: string; count: number }> | null
    duration_ms: number
    error?: string
  }> | null
  body: unknown
  headers?: { set?: Record<string, string> | null; remove?: string[] | null }
  reasoning_effort?: string
  reasoning_effort_before?: string
  reply?: { text: string; stopped: { instance: string; code: string; message: string } | null } | null
}

/** 由插件声明推导出的作用范围（models 与 channel_types）。 */
export function declaredPluginScope(plugin: TaskPluginOption | undefined): RequestPluginScope | null {
  const scope = plugin?.scope
  if (!scope) return null
  const models = scope.models ?? []
  const channelTypes = scope.channelTypes ?? []
  if (models.length === 0 && channelTypes.length === 0) return null
  return { models: [...models], channel_types: [...channelTypes] }
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item))
}

export function samePluginScope(a: RequestPluginScope, b: RequestPluginScope): boolean {
  return sameItems(a.models, b.models) && sameItems(a.channel_types, b.channel_types)
}

/** 实例确认的范围与插件当前声明不同时，提示管理员复核。 */
export function pluginScopeNeedsReview(instance: RequestPluginInstance, plugin: TaskPluginOption | undefined): boolean {
  if (!instance.plugin_scope || !plugin) return false
  const declared = declaredPluginScope(plugin)
  return !declared || !samePluginScope(instance.plugin_scope, declared)
}
