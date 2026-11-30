import { BRAND } from '@/lib/brand'

export type ChatLinkType = 'web' | 'custom-protocol' | 'fluent'

export interface ChatPreset {
  id: string
  name: string
  url: string
  type: ChatLinkType
}

export type RawChatConfig = string | Record<string, unknown> | Array<Record<string, unknown>> | null | undefined

function detectChatLinkType(url: string): ChatLinkType {
  if (url.startsWith('fluent:') || url.includes('chat-link://')) return 'fluent'
  if (!/^https?:\/\//i.test(url)) return 'custom-protocol'
  return 'web'
}

/** status.Chats 是 [{ 名称: URL 模板 }] 形式的数组。 */
export function parseChatConfig(raw: RawChatConfig): ChatPreset[] {
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []

  return parsed
    .map((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).length !== 1) return null
      const [name, value] = Object.entries(entry)[0]
      if (typeof name !== 'string' || typeof value !== 'string' || !value.trim()) return null
      return {
        id: String(index),
        name,
        url: value.trim(),
        type: detectChatLinkType(value.trim()),
      }
    })
    .filter((item): item is ChatPreset => item !== null)
}

export function chatLinkRequiresApiKey(url: string): boolean {
  return (
    url.includes('{key}') ||
    url.includes('{address}') ||
    url.includes('{cherryConfig}') ||
    url.includes('{aionuiConfig}') ||
    url.includes('{deepchatConfig}') ||
    url.includes('{aqbotConfig}')
  )
}

function replaceToken(source: string, token: string, value: string) {
  return source.split(token).join(value)
}

function normalizeApiKey(apiKey?: string): string {
  const trimmed = (apiKey || '').trim()
  return trimmed.startsWith('sk-') ? trimmed : `sk-${trimmed}`
}

function toBase64(value: string) {
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    const bytes = new TextEncoder().encode(value)
    let binary = ''
    bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
    return window.btoa(binary)
  }
  return ''
}

/** 按模板拼出可点击的客户端链接。 */
export function resolveChatUrl(template: string, apiKey: string | undefined, serverAddress: string): string {
  let url = template
  const safeServerAddress = serverAddress || ''
  const safeApiKey = normalizeApiKey(apiKey)

  const configReplacements: [string, string][] = [
    ['{cherryConfig}', JSON.stringify({ id: 'new-api', baseUrl: safeServerAddress, apiKey: safeApiKey })],
    ['{aionuiConfig}', JSON.stringify({ platform: 'new-api', baseUrl: safeServerAddress, apiKey: safeApiKey })],
    ['{deepchatConfig}', JSON.stringify({ id: 'new-api', baseUrl: safeServerAddress, apiKey: safeApiKey })],
  ]
  for (const [token, payload] of configReplacements) {
    if (url.includes(token)) return replaceToken(url, token, encodeURIComponent(toBase64(payload)))
  }

  if (url.includes('{aqbotConfig}')) {
    const query = [
      `name=${encodeURIComponent(BRAND.name)}`,
      `baseurl=${encodeURIComponent(safeServerAddress)}`,
      `apikey=${encodeURIComponent(safeApiKey)}`,
      'type=openai',
    ].join('&')
    return replaceToken(url, '{aqbotConfig}', query)
  }

  if (safeServerAddress) {
    url = replaceToken(url, '{address}', encodeURIComponent(safeServerAddress))
    url = replaceToken(url, '{BASE_URL}', encodeURIComponent(safeServerAddress))
  }
  if (safeApiKey) {
    url = replaceToken(url, '{key}', safeApiKey)
    url = replaceToken(url, '{api_key}', safeApiKey)
  }
  return url
}
