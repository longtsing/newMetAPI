/**
 * 把当前密钥与提示词发送给 FluentRead 浏览器扩展。
 *
 * FluentRead 扩展在页面中注入 `#fluent-new-api-container` 容器并监听其
 * `fluent:prefill` 事件，事件的 detail 携带预填所需的连接信息。
 * 未检测到容器时返回 false，由调用方提示用户安装扩展。
 */

export interface FluentPrefillPayload {
  id: string
  baseUrl: string
  apiKey: string
}

const FLUENT_CONTAINER_ID = 'fluent-new-api-container'
const FLUENT_PREFILL_EVENT = 'fluent:prefill'

/** 与 chat-links.ts 的 normalizeApiKey 一致：只保留一个 sk- 前缀。 */
function normalizeApiKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (!trimmed) return ''
  return `sk-${trimmed.replace(/^(?:sk-)+/i, '')}`
}

/**
 * 将 API 密钥明文发送至 FluentRead。
 * @returns 是否检测到扩展并成功派发事件。
 */
export function sendToFluent(apiKey: string, serverAddress?: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false

  const container = document.getElementById(FLUENT_CONTAINER_ID)
  if (!container) return false

  const payload: FluentPrefillPayload = {
    id: 'new-api',
    baseUrl: serverAddress || window.location.origin,
    apiKey: normalizeApiKey(apiKey),
  }

  container.dispatchEvent(new CustomEvent(FLUENT_PREFILL_EVENT, { detail: payload }))
  return true
}
