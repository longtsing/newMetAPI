import { api } from '@/lib/api'
import type { ChannelItem } from '@/types/channel'

import type {
  BalanceDetail,
  BalanceResult,
  InferenceStatus,
  KeyStatus,
  MultiKeyStatusData,
} from './channelTypes'

/**
 * 渠道管理 API 集合。
 * 当前 api 客户端在 success:false 时自动抛错，调用方用 try/catch 处理。
 */

export interface ChannelTestResult {
  success: boolean
  message?: string
  error_code?: string
  time?: number
  data?: { response_time?: number; error?: string }
  [key: string]: unknown
}

export interface ChannelBalanceResult {
  success: boolean
  message?: string
  balance?: number
  balance_detail?: BalanceDetail | null
  currency?: string
  raw_response?: string
  [key: string]: unknown
}

export interface FetchModelsResult {
  success: boolean
  message?: string
  data?: string[]
  [key: string]: unknown
}

export interface TaskPluginOption {
  key: string
  name: string
  name_i18n?: Record<string, string> | string | null
  task?: boolean
  provider?: boolean
  login?: boolean
  balance?: boolean
  models?: string[]
  baseUrl?: string
  channelConfig?: { properties?: Record<string, unknown> } | null
  keyHint?: Record<string, string> | string | null
  responsesWebsocket?: boolean
  website?: string
  description?: Record<string, string> | null
  icon?: string
  hasIcon?: boolean
  [key: string]: unknown
}

export interface PluginRelayRoute {
  key: string
  incoming_path: string
  upstream_path: string
  converter?: string
  models?: string[] | null
  default_enabled: boolean
}

export interface UpstreamUpdateResponse<T> {
  success: boolean
  message?: string
  data?: T
}

export interface CodexUsageResult {
  success: boolean
  message?: string
  upstream_status?: number
  data?: Record<string, unknown>
  [key: string]: unknown
}

export interface ChannelOps {
  retry_times?: number
  request_policy?: { automatic_disable?: boolean; source?: string }
}

export interface PriorityChange {
  id: number
  previous: number | null
  priority: number | null
}

export interface PriorityOrder {
  revision?: string
  ids?: number[]
  items?: Array<{ id: number; priority: number | null }>
  changes?: PriorityChange[]
  [key: string]: unknown
}

export function getChannel(id: number) {
  return api.get<{ success: boolean; data?: ChannelItem; message?: string }>(`/api/channel/${id}`)
}

export function getChannels(params: Record<string, string | number | boolean | undefined> = {}) {
  return api.get<{
    success: boolean
    data?: { items: ChannelItem[]; total: number }
    message?: string
  }>('/api/channel/', params)
}

export function searchChannels(params: Record<string, string | number | boolean | undefined>) {
  return api.get<{
    success: boolean
    data?: { items: ChannelItem[]; total: number }
    message?: string
  }>('/api/channel/search', params)
}

export function getChannelOps() {
  return api.get<{ success: boolean; data?: ChannelOps; message?: string }>('/api/channel/ops')
}

export function getDefaultBaseUrls() {
  return api.get<{ success: boolean; data?: Record<string, string> }>('/api/channel/default_base_urls')
}

export function getEnabledModels() {
  return api.get<{ success: boolean; data?: string[] }>('/api/channel/models_enabled')
}

export function getAllModels() {
  return api.get<{
    success: boolean
    data?: Array<{ id: string; [key: string]: unknown }>
  }>('/api/channel/models')
}

export function getPrefillGroups(type: 'model' | 'group' = 'model') {
  return api.get<{
    success: boolean
    data?: Array<{ id: number; name: string; items: string | string[] }>
  }>('/api/prefill_group', { type })
}

export function getTaskPluginOptions() {
  return api.get<{ success: boolean; data?: TaskPluginOption[] }>('/api/task_plugin_options')
}

export function getGroups() {
  return api.get<{ success: boolean; data?: string[] }>('/api/group/')
}

export function createChannel(payload: Record<string, unknown>) {
  return api.post<{ success: boolean; message?: string; data?: { ids?: number[] } }>(
    '/api/channel',
    payload
  )
}

export function updateChannel(id: number, payload: Record<string, unknown>) {
  return api.put<{ success: boolean; message?: string; data?: ChannelItem }>(
    '/api/channel/',
    { id, ...payload }
  )
}

export function updateChannelStatus(id: number, status: number) {
  return api.post<{ success: boolean; message?: string }>(`/api/channel/${id}/status`, { status })
}

export function batchUpdateChannelStatus(ids: number[], status: number) {
  return api.post<{ success: boolean; message?: string; data?: number }>(
    '/api/channel/status/batch',
    { ids, status }
  )
}

export function deleteChannel(id: number) {
  return api.delete<{ success: boolean; message?: string }>(`/api/channel/${id}`)
}

export function batchDeleteChannels(ids: number[]) {
  return api.post<{ success: boolean; message?: string; data?: number }>(
    '/api/channel/batch',
    { ids }
  )
}

export function batchSetChannelTag(ids: number[], tag: string | null) {
  return api.post<{ success: boolean; message?: string; data?: number }>(
    '/api/channel/batch/tag',
    { ids, tag }
  )
}

export function testChannel(
  id: number,
  params?: { model?: string; endpoint_type?: string; stream?: boolean }
) {
  return api.get<ChannelTestResult>(`/api/channel/test/${id}`, params)
}

export function updateChannelBalance(id: number) {
  return api.get<ChannelBalanceResult>(`/api/channel/update_balance/${id}`)
}

export function fetchUpstreamModels(id: number) {
  return api.get<FetchModelsResult>(`/api/channel/fetch_models/${id}`)
}

/** 用未保存的表单配置拉取模型预览。 */
export function fetchModelsPreview(data: {
  base_url: string
  type: number
  key?: string
  channel_id?: number
  task_plugin_key?: string
  advanced_custom?: string
  header_override?: string
  proxy?: string
}) {
  return api.post<FetchModelsResult>('/api/channel/fetch_models', data)
}

export function copyChannel(id: number, suffix: string, resetBalance: boolean) {
  return api.post<{ success: boolean; message?: string; data?: { id?: number } }>(
    `/api/channel/copy/${id}`,
    null,
    { params: { suffix, reset_balance: resetBalance } }
  )
}

export function getChannelKey(id: number, proofToken: string, signal?: AbortSignal) {
  return api.post<{ success: boolean; message?: string; data?: { key: string } }>(
    `/api/channel/${id}/key`,
    undefined,
    { headers: { 'X-Security-Proof': proofToken }, signal }
  )
}

export function fixChannelAbilities() {
  return api.post<{
    success: boolean
    message?: string
    data?: { success: number; fails: number }
  }>('/api/channel/fix', undefined)
}

export function deleteDisabledChannels() {
  return api.delete<{ success: boolean; message?: string; data?: number }>(
    '/api/channel/disabled'
  )
}

export function testAllChannels() {
  return api.get<{ success: boolean; message?: string }>('/api/channel/test')
}

export interface ChannelBalanceTask {
  task_id: string
  status: 'pending' | 'running' | 'succeeded' | 'failed'
  state?: { total?: number; processed?: number; progress?: number } | null
  error?: string
}

export function updateAllChannelsBalance() {
  return api.get<{
    success: boolean
    message?: string
    data?: { started?: boolean; task_id?: string; status?: string } | null
  }>('/api/channel/update_balance')
}

export function getChannelBalanceTask(taskId: string) {
  return api.get<{
    success: boolean
    message?: string
    data?: ChannelBalanceTask | null
  }>(`/api/channel/update_balance/task/${encodeURIComponent(taskId)}`)
}

/* ------------------------------ Codex ---------------------------------- */

export function getCodexUsage(channelId: number) {
  return api.get<CodexUsageResult>(`/api/channel/${channelId}/codex/usage`)
}

export function getCodexResetCredits(channelId: number) {
  return api.get<CodexUsageResult>(`/api/channel/${channelId}/codex/usage/reset-credits`)
}

export function resetCodexUsage(channelId: number) {
  return api.post<CodexUsageResult>(`/api/channel/${channelId}/codex/usage/reset`, {})
}

export function refreshCodexCredential(channelId: number) {
  return api.post<CodexUsageResult>(`/api/channel/${channelId}/codex/refresh`, {})
}

/* ---------------------------- Multi key -------------------------------- */

export function manageMultiKeys(params: Record<string, unknown>) {
  return api.post<{ success: boolean; message?: string; data?: MultiKeyStatusData }>(
    '/api/channel/multi_key/manage',
    params
  )
}

export function getMultiKeyStatus(channelId: number, page = 1, pageSize = 10, status?: number) {
  return manageMultiKeys({
    channel_id: channelId,
    action: 'get_key_status',
    page,
    page_size: pageSize,
    status,
  })
}

export function setMultiKeyAction(
  channelId: number,
  action: 'enable_key' | 'disable_key' | 'delete_key',
  keyIndex: number
) {
  return manageMultiKeys({ channel_id: channelId, action, key_index: keyIndex })
}

export function setAllMultiKeys(
  channelId: number,
  action: 'enable_all_keys' | 'disable_all_keys' | 'delete_disabled_keys'
) {
  return manageMultiKeys({ channel_id: channelId, action })
}

/** get_key_status 响应中的 keys 列表。 */
export function extractKeyStatus(data: MultiKeyStatusData | undefined): KeyStatus[] {
  return data?.keys ?? []
}

/* ------------------------------- Tag ----------------------------------- */

export function enableTagChannels(tag: string) {
  return api.post<{ success: boolean; message?: string }>('/api/channel/tag/enabled', { tag })
}

export function disableTagChannels(tag: string) {
  return api.post<{ success: boolean; message?: string }>('/api/channel/tag/disabled', { tag })
}

export function editTagChannels(params: Record<string, unknown>) {
  return api.put<{ success: boolean; message?: string }>('/api/channel/tag', params)
}

export function getTagModels(tag: string) {
  return api.get<{ success: boolean; message?: string; data?: string }>(
    '/api/channel/tag/models',
    { tag }
  )
}

/* ------------------------------ Ollama --------------------------------- */

export function deleteOllamaModel(channelId: number, modelName: string) {
  return api.delete<{ success: boolean; message?: string }>('/api/channel/ollama/delete', {
    body: { channel_id: channelId, model_name: modelName },
  })
}

export function getOllamaVersion(channelId: number) {
  return api.get<{ success: boolean; message?: string; data?: { version: string } }>(
    `/api/channel/ollama/version/${channelId}`
  )
}

/* ---------------------------- Inference -------------------------------- */

export function getInferenceStatus(
  channelId: number,
  provider: 'vllm' | 'sglang',
  signal?: AbortSignal
) {
  return api.get<{ success: boolean; data?: InferenceStatus; message?: string }>(
    `/api/channel/${channelId}/${provider}/status`,
    undefined,
    { signal }
  )
}

/* ------------------------- Upstream updates ---------------------------- */

export function detectChannelUpdates(channelId: number) {
  return api.post<UpstreamUpdateResponse<{ add_models: string[] | null; remove_models: string[] | null }>>(
    '/api/channel/upstream_updates/detect',
    { id: channelId }
  )
}

export function applyChannelUpdates(
  channelId: number,
  addModels: string[],
  removeModels: string[]
) {
  return api.post<UpstreamUpdateResponse<{
    added_models: string[] | null
    removed_models: string[] | null
    remaining_models: string[] | null
    remaining_remove_models: string[] | null
  }>>('/api/channel/upstream_updates/apply', {
    id: channelId,
    add_models: addModels,
    ignore_models: [],
    remove_models: removeModels,
  })
}

export function detectAllUpdates() {
  return api.post<{ success: boolean; message?: string }>(
    '/api/channel/upstream_updates/detect_all',
    {}
  )
}

export function applyAllUpdates() {
  return api.post<{
    success: boolean
    message?: string
    data?: {
      processed_channels?: number
      added_models?: number
      removed_models?: number
      failed_channel_ids?: number[]
    }
  }>('/api/channel/upstream_updates/apply_all', {})
}

/* ------------------------------ Priority ------------------------------- */

export function getChannelPriorityOrder() {
  return api.get<{ success: boolean; data?: PriorityOrder }>(
    '/api/channel/priority/order'
  )
}

export function reorderChannelPriority(move: {
  id?: number
  target_id?: number
  position?: 'before' | 'after' | 'same'
  revision?: string
  preview?: boolean
  restore?: Array<{ id: number; previous: number | null; priority: number | null }>
}) {
  return api.post<{ success: boolean; data?: PriorityOrder }>(
    '/api/channel/priority/reorder',
    move
  )
}

/** 从 channels settings JSON 解析上游更新待处理模型。 */
export function parseUpstreamUpdateMeta(row: ChannelItem): {
  enabled: boolean
  pendingAddModels: string[]
  pendingRemoveModels: string[]
  lastCheckTime?: number
} {
  let settings: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(String(row.settings || '{}'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      settings = parsed as Record<string, unknown>
    }
  } catch {
    /* ignore */
  }
  const asModels = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.map((m) => String(m || '').trim()).filter(Boolean)
      : []
  return {
    enabled: settings.upstream_model_update_check_enabled === true,
    pendingAddModels: asModels(settings.upstream_model_update_last_detected_models),
    pendingRemoveModels: asModels(settings.upstream_model_update_last_removed_models),
    lastCheckTime: typeof settings.upstream_model_update_last_check_time === 'number'
      ? settings.upstream_model_update_last_check_time
      : undefined,
  }
}
