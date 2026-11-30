export type NotifyType = 'email' | 'webhook' | 'bark' | 'gotify'

export interface UserSettings {
  language?: string
  notify_type?: NotifyType
  quota_warning_threshold?: number
  quota_warning_enabled?: boolean
  notification_email?: string
  webhook_url?: string
  webhook_secret?: string
  bark_url?: string
  gotify_url?: string
  gotify_token?: string
  gotify_priority?: number
  accept_unset_model_ratio_model?: boolean
  record_ip_log?: boolean
  upstream_model_update_notify_enabled?: boolean
  channel_notify_enabled?: boolean
  [key: string]: unknown
}

export function parseUserSettings(setting?: unknown): UserSettings {
  if (!setting) return {}
  if (typeof setting === 'object' && !Array.isArray(setting)) {
    return setting as UserSettings
  }
  if (typeof setting !== 'string' || !setting.trim()) return {}
  try {
    const parsed = JSON.parse(setting)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as UserSettings)
      : {}
  } catch {
    return {}
  }
}

export function normalizeUserSettings(setting?: unknown): Omit<UserSettings, 'record_ip_log'> {
  const parsed = parseUserSettings(setting)
  const methods: NotifyType[] = ['email', 'webhook', 'bark', 'gotify']
  return {
    ...parsed,
    notify_type: methods.includes(parsed.notify_type as NotifyType) ? (parsed.notify_type as NotifyType) : 'email',
    quota_warning_threshold: Number(parsed.quota_warning_threshold ?? 0),
    notification_email: parsed.notification_email ?? '',
    webhook_url: parsed.webhook_url ?? '',
    webhook_secret: parsed.webhook_secret ?? '',
    bark_url: parsed.bark_url ?? '',
    gotify_url: parsed.gotify_url ?? '',
    gotify_token: parsed.gotify_token ?? '',
    gotify_priority: Number(parsed.gotify_priority ?? 5),
    accept_unset_model_ratio_model: !!parsed.accept_unset_model_ratio_model,
    upstream_model_update_notify_enabled: !!parsed.upstream_model_update_notify_enabled,
  }
}

export function mergeUserSettings(setting: unknown, patch: UserSettings): string {
  return JSON.stringify({ ...parseUserSettings(setting), ...patch })
}
