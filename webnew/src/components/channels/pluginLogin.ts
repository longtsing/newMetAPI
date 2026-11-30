import { computed, onUnmounted, ref, watch } from 'vue'

import { api } from '@/lib/api'

/**
 * 任务插件登录状态机。
 * 服务端驱动每一步，浏览器只负责收集输入和轮询。
 */

export const PLUGIN_LOGIN_BROADCAST_CHANNEL = 'new-api-plugin-login'

const DEFAULT_POLL_INTERVAL = 5

export type LocalizedText = string | Record<string, string> | null | undefined

export function resolveLocalizedText(value: LocalizedText, language = 'zh'): string {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  const parts = [language, language.split('-')[0], 'en', 'zh-CN', 'zh']
  for (const key of parts) {
    if (key && typeof value[key] === 'string') return value[key]
  }
  return Object.values(value).find((item) => typeof item === 'string') ?? ''
}

export interface PluginLoginField {
  name: string
  label?: LocalizedText
  type: 'text' | 'password' | 'textarea'
  required?: boolean
  placeholder?: LocalizedText
  description?: LocalizedText
}

export interface PluginCredentialSummary {
  index: number
  label?: string
  account_id?: string
  expires_at?: number
  needs_login?: boolean
}

export type PluginLoginStep =
  | { type: 'redirect'; url: string }
  | { type: 'paste'; url: string; hint?: LocalizedText }
  | {
      type: 'device'
      user_code: string
      verification_uri: string
      verification_uri_complete?: string
      interval?: number
      expires_at?: number
    }
  | { type: 'pending'; interval?: number }
  | { type: 'fields'; fields: PluginLoginField[] }
  | { type: 'done'; credential?: PluginCredentialSummary }

export type PluginLoginInput =
  | { callback_url: string }
  | { fields: Record<string, string> }
  | { poll: true }

export type PluginLoginRequest =
  | { kind: 'start' }
  | { kind: 'continue'; input: PluginLoginInput }

export type PluginLoginStatus = 'idle' | 'busy' | 'failed'

export interface PluginLoginState {
  flow: string | null
  step: PluginLoginStep | null
  interval: number
  status: PluginLoginStatus
  request: PluginLoginRequest | null
  error: unknown
  ended: boolean
}

export type PluginLoginEvent =
  | { type: 'request'; request: PluginLoginRequest }
  | { type: 'started'; flow: string; step: PluginLoginStep }
  | { type: 'received'; step: PluginLoginStep }
  | { type: 'failed'; error: unknown; ended?: boolean }

export function createInitialState(): PluginLoginState {
  return {
    flow: null,
    step: null,
    interval: DEFAULT_POLL_INTERVAL,
    status: 'idle',
    request: null,
    error: null,
    ended: false,
  }
}

function pollInterval(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.max(1, value)
    : fallback
}

function applyStep(state: PluginLoginState, step: PluginLoginStep): PluginLoginState {
  const next: PluginLoginState = { ...state }
  next.status = 'idle'
  next.request = null
  next.error = null
  next.ended = false

  if (step.type === 'pending') {
    next.step = isPluginLoginPolling(state.step) ? state.step : step
    next.interval = pollInterval(step.interval, state.interval)
    return next
  }

  next.step = step
  if (step.type === 'device') {
    next.interval = pollInterval(step.interval, DEFAULT_POLL_INTERVAL)
  }
  return next
}

export function pluginLoginReducer(
  state: PluginLoginState,
  event: PluginLoginEvent
): PluginLoginState {
  if (event.type === 'request') {
    const base = event.request.kind === 'start' ? createInitialState() : state
    return { ...base, status: 'busy', request: event.request, error: null }
  }
  if (event.type === 'started') {
    return applyStep({ ...createInitialState(), flow: event.flow }, event.step)
  }
  if (event.type === 'received') {
    return state.step?.type === 'done' ? state : applyStep(state, event.step)
  }
  return {
    ...state,
    status: 'failed',
    error: event.error,
    ended: event.ended ?? endsPluginLogin(event.error),
  }
}

/** 设备码与 pending 步骤由浏览器持续轮询直到服务商确认。 */
export function isPluginLoginPolling(step: PluginLoginStep | null): boolean {
  return step?.type === 'device' || step?.type === 'pending'
}

const STEP_TYPES = ['redirect', 'paste', 'device', 'pending', 'fields', 'done']

/** 回调页通过 BroadcastChannel 把服务端返回的步骤发给登录对话框。 */
export function readPluginLoginMessage(
  data: unknown,
  channelId: number
): PluginLoginStep | null {
  if (data === null || typeof data !== 'object') return null
  const envelope = data as { channel_id?: unknown; step?: { type?: unknown } | null }
  if (envelope.channel_id !== channelId || envelope.step == null) return null
  const step = envelope.step
  if (typeof step.type !== 'string') return null
  return STEP_TYPES.includes(step.type) ? (step as PluginLoginStep) : null
}

/** 回调页失败时只携带 state（即 flow token），对话框据此匹配流程。 */
export function readPluginLoginFailure(
  data: unknown,
  flow: string | null
): string | null {
  if (!flow || data === null || typeof data !== 'object') return null
  const { state, error } = data as { state?: unknown; error?: unknown }
  if (state !== flow) return null
  return typeof error === 'string' ? error : null
}

const LOGIN_ENDING_MESSAGES = new Set([
  'Login flow is invalid or has expired',
  'The device code has expired',
  'Credential index out of range',
  'Logged in to a different account than the credential being replaced',
  'This account is already logged in on another credential of this plugin',
  "This channel's key cannot hold another account",
  "This channel's key format cannot hold plugin credentials",
  "This channel's plugin does not support login",
])

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object') {
    const payload = error as { message?: unknown; response?: { data?: { message?: unknown } } }
    if (typeof payload.message === 'string') return payload.message
    if (typeof payload.response?.data?.message === 'string') {
      return payload.response.data.message
    }
  }
  return ''
}

/** 流程已结束、重试无意义的错误：只能重新发起登录。 */
export function endsPluginLogin(error: unknown): boolean {
  return LOGIN_ENDING_MESSAGES.has(errorMessage(error))
}

/** 从粘贴的登录页地址中读取 redirect_uri（OAuth 标准参数）。 */
export function readPluginLoginRedirect(url: string): string | null {
  let redirect: string | null
  try {
    redirect = new URL(url).searchParams.get('redirect_uri')
  } catch {
    return null
  }
  return redirect && /^https?:\/\//i.test(redirect) ? redirect : null
}

/* ------------------------------- API ---------------------------------- */

export function startPluginLogin(
  channelId: number,
  keyIndex: number | null,
  add = false
) {
  return api.post<{
    success: boolean
    data: { flow: string; step: PluginLoginStep }
  }>(
    `/api/channel/${channelId}/plugin_login`,
    add ? { add: true } : { key_index: keyIndex }
  )
}

export function continuePluginLogin(
  channelId: number,
  flow: string,
  input: PluginLoginInput
) {
  return api.post<{ success: boolean; data: { step: PluginLoginStep } }>(
    `/api/channel/${channelId}/plugin_login/continue`,
    { flow, input }
  )
}

export function submitPluginLoginCallback(
  plugin: string,
  params: Record<string, string>
) {
  return api.post<{
    success: boolean
    data: { channel_id: number; step: PluginLoginStep }
  }>('/api/channel/plugin_login/callback', { plugin, params })
}

export function getPluginCredentials(channelId: number) {
  return api.get<{
    success: boolean
    data: { items: PluginCredentialSummary[] | null }
  }>(`/api/channel/${channelId}/plugin_credentials`)
}

/* ----------------------------- Composable ----------------------------- */

export interface UsePluginLoginOptions {
  channelId: () => number
  keyIndex: () => number | null
  add?: () => boolean
  onDone?: () => void
}

/**
 * 驱动一次登录流程。对话框每次打开调用 restart() 发起新流程；关闭时 reset()。
 */
export function usePluginLogin(options: UsePluginLoginOptions) {
  const state = ref<PluginLoginState>(createInitialState())
  const now = ref(Date.now())
  let alive = true
  let generation = 0
  let pollTimer: number | undefined
  let clockTimer: number | undefined
  let channel: BroadcastChannel | null = null
  let doneNotified = false

  const step = computed(() => state.value.step)
  const secondsLeft = computed(() => {
    const current = step.value
    if (!current || current.type !== 'device' || !current.expires_at) return null
    return Math.max(0, Math.ceil(current.expires_at - now.value / 1000))
  })
  const expired = computed(() => secondsLeft.value === 0)

  function dispatch(event: PluginLoginEvent) {
    state.value = pluginLoginReducer(state.value, event)
  }

  function clearTimers() {
    window.clearTimeout(pollTimer)
    window.clearInterval(clockTimer)
    pollTimer = undefined
    clockTimer = undefined
  }

  function closeBroadcast() {
    if (channel) {
      channel.onmessage = null
      channel.close()
      channel = null
    }
  }

  async function send(request: PluginLoginRequest, flow: string | null) {
    const current = generation
    const stale = () => !alive || current !== generation
    dispatch({ type: 'request', request })
    try {
      if (request.kind === 'start') {
        const res = await startPluginLogin(
          options.channelId(),
          options.keyIndex(),
          options.add?.() ?? false
        )
        if (!stale()) {
          dispatch({ type: 'started', flow: res.data.flow, step: res.data.step })
        }
      } else {
        const res = await continuePluginLogin(
          options.channelId(),
          flow ?? '',
          request.input
        )
        if (!stale()) dispatch({ type: 'received', step: res.data.step })
      }
    } catch (error) {
      if (!stale()) dispatch({ type: 'failed', error })
    }
  }

  function restart() {
    generation += 1
    clearTimers()
    closeBroadcast()
    doneNotified = false
    void send({ kind: 'start' }, null)
  }

  function reset() {
    generation += 1
    clearTimers()
    closeBroadcast()
    state.value = createInitialState()
    doneNotified = false
  }

  function retry() {
    const request = state.value.request
    if (request) void send(request, state.value.flow)
  }

  function submit(input: PluginLoginInput) {
    void send({ kind: 'continue', input }, state.value.flow)
  }

  // 轮询按绝对时间倒计时（另一标签页被节流时也不会失准）。
  watch(
    [step, () => state.value.status, expired],
    () => {
      window.clearTimeout(pollTimer)
      const current = step.value
      const shouldPoll =
        state.value.status === 'idle' &&
        !!current &&
        isPluginLoginPolling(current) &&
        !expired.value
      if (!shouldPoll) return
      pollTimer = window.setTimeout(() => {
        void send({ kind: 'continue', input: { poll: true } }, state.value.flow)
      }, state.value.interval * 1000)
    },
    { immediate: true }
  )

  watch(
    () => (step.value?.type === 'device' ? step.value.expires_at : null),
    (expiresAt) => {
      window.clearInterval(clockTimer)
      if (expiresAt == null) return
      now.value = Date.now()
      clockTimer = window.setInterval(() => {
        now.value = Date.now()
      }, 1000)
    },
    { immediate: true }
  )

  // redirect 步骤等待另一个标签页的回调页广播结果。
  watch(
    () => step.value?.type === 'redirect',
    (awaiting) => {
      closeBroadcast()
      if (!awaiting || typeof BroadcastChannel === 'undefined') return
      channel = new BroadcastChannel(PLUGIN_LOGIN_BROADCAST_CHANNEL)
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!alive) return
        const data = event.data
        const next = readPluginLoginMessage(data, options.channelId())
        if (next) {
          dispatch({ type: 'received', step: next })
          return
        }
        const error = readPluginLoginFailure(data, state.value.flow)
        if (error !== null) {
          dispatch({ type: 'failed', error: new Error(error), ended: true })
        }
      }
    },
    { immediate: true }
  )

  watch(
    () => step.value?.type === 'done',
    (done) => {
      if (done && !doneNotified) {
        doneNotified = true
        options.onDone?.()
      }
    },
    { immediate: true }
  )

  onUnmounted(() => {
    alive = false
    clearTimers()
    closeBroadcast()
  })

  return {
    state,
    secondsLeft,
    expired,
    restart,
    reset,
    retry,
    submit,
  }
}
