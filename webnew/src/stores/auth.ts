import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import {
  api,
  bootstrapAuth,
  getAuthBundle,
  isAuthBundle,
  onAuthChange,
  refreshAuth,
  setAuthBundle,
  type AuthBundle,
  type AuthUser,
} from '@/lib/api'

export type { AuthUser } from '@/lib/api'

interface LoginResponse {
  success: boolean
  message?: string
  data?: AuthBundle | Record<string, unknown>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const verificationMessage = (data?: unknown) => {
  const challenge = isRecord(data) ? data : null
  const rawMethods =
    challenge && Array.isArray(challenge.methods) ? challenge.methods : []
  const methods = rawMethods
    .map((item) => (isRecord(item) && typeof item.name === 'string' ? item.name : ''))
    .filter(Boolean)
    .join('、')
  return methods
    ? `该账号开启了二次验证（${methods}），请先完成验证后重试。`
    : '该账号开启了二次验证，请先完成验证后重试。'
}

export const useAuthStore = defineStore('auth', () => {
  const bundle = getAuthBundle()
  const user = ref<AuthUser | null>(bundle?.user ?? null)
  const token = ref<string | null>(bundle?.access_token ?? null)
  const loading = ref(false)
  const bootstrapped = ref(false)

  const isSignedIn = computed(() => !!user.value)
  const isAdmin = computed(() => (user.value?.role ?? 0) >= 10)
  const isRoot = computed(() => (user.value?.role ?? 0) >= 100)
  const displayName = computed(
    () => user.value?.display_name || user.value?.username || '未登录'
  )
  const initials = computed(() => displayName.value.slice(0, 1).toUpperCase())

  // API 层在 token 轮换/401 时会更新 bundle，这里同步 Pinia 状态。
  onAuthChange((next) => {
    user.value = next?.user ?? null
    token.value = next?.access_token ?? null
  })

  function applyBundle(next: AuthBundle | null | undefined) {
    if (!isAuthBundle(next)) return
    setAuthBundle(next)
    user.value = next.user
    token.value = next.access_token
  }

  function clear() {
    setAuthBundle(null)
    user.value = null
    token.value = null
  }

  async function fetchSelf() {
    const res = await api.get<{ success: boolean; data: AuthUser }>('/api/user/self', undefined, {
      skipAuthHandler: true,
    })
    if (res?.data) {
      user.value = res.data
      const current = getAuthBundle()
      if (current) setAuthBundle({ ...current, user: res.data })
    }
    return user.value
  }

  async function bootstrap() {
    if (bootstrapped.value) return
    loading.value = true
    try {
      const resolved = await bootstrapAuth()
      if (resolved) {
        user.value = resolved.user
        token.value = resolved.access_token
      } else {
        clear()
      }
    } catch {
      clear()
    } finally {
      loading.value = false
      bootstrapped.value = true
    }
  }

  async function login(payload: {
    username: string
    password: string
    turnstile?: string
  }) {
    loading.value = true
    try {
      const res = await api.post<LoginResponse>(
        '/api/user/login',
        { username: payload.username, password: payload.password },
        {
          skipAuthHandler: true,
          params: { turnstile: payload.turnstile || undefined },
        }
      )
      if (res.success === false || !isAuthBundle(res.data)) {
        throw new Error(res.data ? verificationMessage(res.data) : res.message || '登录失败')
      }
      applyBundle(res.data)
      try {
        await fetchSelf()
      } catch {
        // bundle 中已有用户信息，self 请求失败不影响登录态。
      }
      return user.value
    } finally {
      loading.value = false
    }
  }

  async function register(payload: {
    username: string
    password: string
    email?: string
    verification_code?: string
    aff_code?: string
    turnstile?: string
  }) {
    return api.post<{ success: boolean; message: string }>(
      '/api/user/register',
      payload,
      { skipAuthHandler: true }
    )
  }

  async function logout() {
    try {
      await api.post('/api/user/auth/logout', undefined, { skipAuthHandler: true })
    } catch {
      // 即使请求失败也要清理本地状态
    } finally {
      clear()
    }
  }

  async function refresh() {
    const bundle = await refreshAuth()
    if (bundle) {
      user.value = bundle.user
      token.value = bundle.access_token
    }
    return bundle
  }

  function refreshUser(patch: Partial<AuthUser>) {
    if (!user.value) return
    user.value = { ...user.value, ...patch }
    const current = getAuthBundle()
    if (current) setAuthBundle({ ...current, user: user.value })
  }

  return {
    user,
    token,
    loading,
    bootstrapped,
    isSignedIn,
    isAdmin,
    isRoot,
    displayName,
    initials,
    bootstrap,
    fetchSelf,
    login,
    register,
    logout,
    refresh,
    clear,
    refreshUser,
  }
})
