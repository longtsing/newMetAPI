import { api } from '@/lib/api'

interface TokenLike {
  id: number
  status?: number
}

/**
 * 取当前账号第一个启用的 API 密钥明文，用于聊天预设链接。
 */
export async function fetchActiveChatKey(): Promise<string> {
  const res = await api.get<{
    success?: boolean
    data?: TokenLike[] | { items?: TokenLike[] }
  }>('/api/token/', { p: 1, size: 50 })

  const payload = res.data
  const items = Array.isArray(payload)
    ? payload
    : (payload?.items ?? [])
  const active = items.find((item) => item.status === 1)
  if (!active) {
    throw new Error('没有可用的 API 密钥，请先创建或启用一个密钥。')
  }

  const keyRes = await api.post<{ success?: boolean; data?: { key?: string } }>(
    `/api/token/${active.id}/key`
  )
  const rawKey = keyRes.data?.key
  if (!rawKey) {
    throw new Error('无法读取 API 密钥明文。')
  }
  return rawKey.startsWith('sk-') ? rawKey : `sk-${rawKey}`
}
