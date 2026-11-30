/**
 * 平台前端 HTTP 客户端。
 *
 * 后端使用 access_token（Bearer）+ HttpOnly refresh cookie 的会话机制：
 * - access_token 有效期约 15 分钟，过期后通过 /api/user/auth/refresh 轮换；
 * - refresh cookie 只能由浏览器在同源请求中携带，因此刷新必须走 fetch。
 * - 开发环境通过本地代理访问后端，保持同源。
 */

export class ApiError extends Error {
  status: number
  code?: string
  payload?: unknown

  constructor(message: string, status = 0, code?: string, payload?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.payload = payload
  }
}

export interface AuthUser {
  id: number
  username: string
  display_name?: string
  email?: string
  role: number
  status?: number
  group?: string
  quota?: number
  used_quota?: number
  request_count?: number
  aff_code?: string
  aff_count?: number
  aff_quota?: number
  aff_history_quota?: number
  inviter_id?: number
  has_password?: boolean
  permissions?: Record<string, unknown>
  [key: string]: unknown
}

export interface LoginSession {
  sid: string
  current: boolean
  login_method: string
  ip: string
  user_agent: string
  created_at: number
  last_active_at: number
  expires_at: number
}

export interface AuthBundle {
  access_token: string
  token_type: string
  access_expires_at: number
  session: LoginSession
  user: AuthUser
}

type UnauthorizedHandler = () => void
type AuthChangeHandler = (bundle: AuthBundle | null) => void

const AUTH_STORAGE_KEY = 'newmetapi:auth-bundle'
const LEGACY_TOKEN_KEY = 'newmetapi:access-token'
const REFRESH_COOKIE_HINT = 'new_api_has_session'
const REFRESH_PATH = '/api/user/auth/refresh'
/** 提前 60 秒刷新，避免请求过程中 token 过期。 */
const REFRESH_AHEAD_SECONDS = 60

let authBundle: AuthBundle | null = null
let accessToken: string | null = null
let unauthorizedHandler: UnauthorizedHandler | null = null
const authChangeHandlers = new Set<AuthChangeHandler>()
let refreshPromise: Promise<AuthBundle | null> | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isAuthBundle(value: unknown): value is AuthBundle {
  if (!isRecord(value)) return false
  const user = value.user
  const session = value.session
  return (
    typeof value.access_token === 'string' &&
    value.access_token.length > 0 &&
    typeof value.token_type === 'string' &&
    typeof value.access_expires_at === 'number' &&
    Number.isFinite(value.access_expires_at) &&
    isRecord(user) &&
    typeof user.id === 'number' &&
    typeof user.username === 'string' &&
    typeof user.role === 'number' &&
    isRecord(session) &&
    typeof session.sid === 'string'
  )
}

function persist(bundle: AuthBundle | null) {
  try {
    if (bundle) sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(bundle))
    else {
      sessionStorage.removeItem(AUTH_STORAGE_KEY)
      sessionStorage.removeItem(LEGACY_TOKEN_KEY)
    }
  } catch {
    // 隐私模式下 sessionStorage 可能不可用，内存态仍然有效。
  }
}

export function setAuthBundle(bundle: AuthBundle | null) {
  authBundle = bundle && isAuthBundle(bundle) ? bundle : null
  accessToken = authBundle?.access_token ?? null
  persist(authBundle)
  authChangeHandlers.forEach((handler) => handler(authBundle))
}

export function getAuthBundle() {
  return authBundle
}

export function onAuthChange(handler: AuthChangeHandler) {
  authChangeHandlers.add(handler)
  return () => authChangeHandlers.delete(handler)
}

/** 兼容旧调用：仅设置一个临时 Bearer token。 */
export function setAccessToken(token: string | null) {
  accessToken = token
  if (!token && !authBundle) persist(null)
}

export function getAccessToken() {
  return accessToken
}

export function onUnauthorized(handler: UnauthorizedHandler) {
  unauthorizedHandler = handler
}

export function hasSessionHint() {
  if (typeof document === 'undefined') return false
  return document.cookie.split(';').some((item) => item.trim().startsWith(`${REFRESH_COOKIE_HINT}=`))
}

function bundleFromStorage(): AuthBundle | null {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isAuthBundle(parsed) ? parsed : null
  } catch {
    return null
  }
}

function tokenStillValid(bundle: AuthBundle) {
  return bundle.access_expires_at > Math.floor(Date.now() / 1000) + REFRESH_AHEAD_SECONDS
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const text = await response.text()
    if (!text) return null
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 通过 refresh cookie 换取新的access token；并发调用共用同一个请求。 */
export function refreshAuth(): Promise<AuthBundle | null> {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache, no-store',
    }
    if (authBundle?.session?.sid) headers['X-Auth-Session'] = authBundle.session.sid
    let response: Response
    try {
      response = await fetch(REFRESH_PATH, {
        method: 'POST',
        credentials: 'include',
        headers,
      })
    } catch {
      // 网络故障不应清空本地会话，下一次请求可再次尝试。
      return authBundle
    }

    const payload = await readJson(response)
    if (response.ok && payload?.success === true && isAuthBundle(payload.data)) {
      setAuthBundle(payload.data)
      return authBundle
    }
    if (response.status === 401 || response.status === 403 || response.status === 409) {
      setAuthBundle(null)
      return null
    }
    // 5xx 等临时错误保留会话，交给调用方报错。
    return authBundle
  })().finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

/** 应用启动：优先使用内存中的有效 token，其次尝试 refresh cookie。 */
export async function bootstrapAuth(): Promise<AuthBundle | null> {
  if (!authBundle) {
    const stored = bundleFromStorage()
    if (stored) {
      authBundle = stored
      accessToken = stored.access_token
    }
  }
  if (authBundle && tokenStillValid(authBundle)) return authBundle
  if (authBundle || hasSessionHint()) return refreshAuth()
  return null
}

async function ensureToken(): Promise<void> {
  if (authBundle && !tokenStillValid(authBundle)) await refreshAuth()
}

/** 供流式请求（fetch 直连）使用，确保拿到未过期的 access token。 */
export async function getFreshAccessToken(): Promise<string | null> {
  await ensureToken()
  return accessToken
}

export type QueryValue = string | number | boolean | null | undefined

export function buildQuery(params?: Record<string, QueryValue>): string {
  if (!params) return ''
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') return
    search.append(key, String(value))
  })
  const query = search.toString()
  return query ? `?${query}` : ''
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  body?: unknown
  params?: Record<string, QueryValue>
  headers?: Record<string, string>
  signal?: AbortSignal
  /** 跳过 401 统一处理（登录、bootstrap 等场景） */
  skipAuthHandler?: boolean
  timeoutMs?: number
}

export interface ApiResponse<T = unknown> {
  success: boolean
  message?: string
  data?: T
  code?: string
  [key: string]: unknown
}

function joinUrl(path: string, params?: Record<string, QueryValue>) {
  const base = path.startsWith('/') ? path : `/${path}`
  const [pathname, existingQuery] = base.split('?')
  const query = buildQuery(params)
  if (!query) return existingQuery ? `${pathname}?${existingQuery}` : pathname
  if (!existingQuery) return `${pathname}${query}`
  return `${pathname}?${existingQuery}&${query.slice(1)}`
}

function messageFromPayload(payload: Record<string, unknown> | null, status: number): string {
  const message = payload?.message
  if (typeof message === 'string' && message.trim()) return message
  const error = payload?.error
  if (isRecord(error) && typeof error.message === 'string' && error.message.trim()) {
    return error.message
  }
  return `请求失败（HTTP ${status}）`
}

async function doFetch(
  url: string,
  options: RequestOptions,
  token: string | null
): Promise<{ response: Response; payload: Record<string, unknown> | null }> {
  const {
    method = 'GET',
    body,
    headers = {},
    signal,
    timeoutMs = 30_000,
  } = options

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  }
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json'
  if (token) requestHeaders.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new ApiError('请求超时，请稍后重试', 0)
    }
    throw new ApiError('网络异常，无法连接到服务端', 0)
  } finally {
    clearTimeout(timer)
  }

  return { response, payload: await readJson(response) }
}

export async function request<T = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { skipAuthHandler = false } = options
  if (!skipAuthHandler) await ensureToken()

  const url = joinUrl(path, options.params)
  let { response, payload } = await doFetch(url, options, accessToken)

  if (response.status === 401 && !skipAuthHandler && !path.startsWith(REFRESH_PATH)) {
    const rotated = await refreshAuth()
    if (rotated) {
      ;({ response, payload } = await doFetch(url, options, rotated.access_token))
    }
    if (response.status === 401) {
      unauthorizedHandler?.()
    }
  }

  if (!response.ok) {
    const code = typeof payload?.code === 'string' ? payload.code : undefined
    const nestedCode = isRecord(payload?.error) && typeof payload.error.code === 'string'
      ? (payload.error.code as string)
      : undefined
    throw new ApiError(
      messageFromPayload(payload, response.status),
      response.status,
      code ?? nestedCode,
      payload
    )
  }

  if (payload && payload.success === false) {
    throw new ApiError(
      messageFromPayload(payload, response.status),
      response.status,
      typeof payload.code === 'string' ? payload.code : undefined,
      payload
    )
  }

  return (payload ?? ({} as ApiResponse<T>)) as T
}

export const api = {
  get: <T = unknown>(path: string, params?: Record<string, QueryValue>, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'GET', params }),
  post: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  delete: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'DELETE', body }),
  patch: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
}

export function unwrap<T>(response: ApiResponse<T>): T {
  return response.data as T
}
