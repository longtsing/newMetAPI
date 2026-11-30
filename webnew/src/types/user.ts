export interface UserDetail {
  id: number
  username: string
  display_name: string
  role: number
  status: number
  group?: string
  quota?: number
  used_quota?: number
  request_count?: number
  remark?: string
  password?: string
  email?: string
  github_id?: string
  discord_id?: string
  oidc_id?: string
  wechat_id?: string
  telegram_id?: string
  linux_do_id?: string
  admin_permissions?: Record<string, Record<string, boolean>>
  DeletedAt?: string | null
  created_at?: number
  last_login_at?: number
  aff_count?: number
  aff_quota?: number
  inviter_id?: number
  [key: string]: unknown
}

export interface PermissionCatalog {
  resources: {
    resource: string
    label_key: string
    actions: { action: string; label_key: string; description_key?: string }[]
  }[]
}
