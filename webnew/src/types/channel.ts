export interface ChannelItem {
  id: number
  type: number
  key?: string
  openai_organization?: string
  test_model?: string
  status: number
  name: string
  weight?: number
  created_time?: number
  test_time?: number
  response_time?: number
  base_url?: string
  other?: string
  balance?: number
  balance_updated_time?: number
  models?: string
  group?: string
  used_quota?: number
  model_mapping?: string
  status_code_mapping?: string
  priority?: number
  auto_ban?: number
  other_info?: string
  tag?: string
  setting?: string
  param_override?: string
  header_override?: string
  remark?: string
  settings?: string
  channel_info?: {
    is_multi_key?: boolean
    multi_key_size?: number
    multi_key_status_list?: unknown
    multi_key_mode?: string
  }
  [key: string]: unknown
}
