import { defineStore } from 'pinia'
import { ref } from 'vue'

import { api } from '@/lib/api'

/** 安全验证使用的 scope 常量。 */
export type SecurityProofScope =
  | 'admin.user.create'
  | 'admin.user.update'
  | 'admin.user.delete'
  | 'admin.user.manage'
  | 'admin.user.passkey.reset'
  | 'admin.user.2fa.disable'
  | 'admin.user.binding.clear'
  | 'channel.key.read'
  | 'access_token.generate'
  | 'access_token.update'
  | 'access_token.revoke'
  | '2fa.setup'
  | '2fa.disable'
  | '2fa.backup_codes.regenerate'
  | 'passkey.register'
  | 'passkey.delete'
  | 'account.password.change'
  | 'account.password.set'
  | 'account.binding.bind'
  | 'account.binding.unbind'
  | 'account.delete'

export type VerificationMethodName = 'password' | '2fa' | 'session' | 'passkey' | 'oauth'

export interface VerificationOperation {
  scope: SecurityProofScope
  context?: Record<string, unknown>
  title?: string
  description?: string
}

export interface VerificationMethodOption {
  method: VerificationMethodName
  available: boolean
  reason?: string
}

export interface SecurityProof {
  proof_token: string
  expires_at: number
  method: VerificationMethodName
  scope: SecurityProofScope
}

interface PendingRequest {
  operation: VerificationOperation
  methods: VerificationMethodOption[]
  passwordEncryptionEnabled: boolean
  resolve: (token: string | null) => void
}

interface VerificationRequirements {
  methods?: VerificationMethodOption[]
  password_encryption_enabled?: boolean
}

export const useSecurityStore = defineStore('security', () => {
  const pending = ref<PendingRequest | null>(null)
  const method = ref<VerificationMethodName>('password')
  const password = ref('')
  const code = ref('')
  const error = ref('')
  const verifying = ref(false)
  /** 仅保存在内存中，避免管理员连续操作时重复输入密码。 */
  const rememberedPassword = ref('')

  /**
   * 请求一次安全验证。会弹出全局验证对话框，用户验证成功后返回 proof_token。
   * 取消或失败返回 null。
   */
  async function requestProof(operation: VerificationOperation): Promise<string | null> {
    if (pending.value) return null

    let requirements: VerificationRequirements | undefined
    try {
      const res = await api.get<{
        success: boolean
        data?: VerificationRequirements
        message?: string
      }>('/api/verify/methods', { scope: operation.scope })
      requirements = res.data
    } catch {
      // 无法查询验证方式时仍然弹出对话框，由提交阶段给出明确错误。
    }

    const available = (requirements?.methods ?? []).filter((item) => item.available)
    const usable = available.length
      ? available
      : ([{ method: 'password', available: true }] as VerificationMethodOption[])

    method.value = usable.some((item) => item.method === 'password') ? 'password' : usable[0].method
    password.value = rememberedPassword.value
    code.value = ''
    error.value = ''

    return new Promise<string | null>((resolve) => {
      pending.value = {
        operation,
        methods: usable,
        passwordEncryptionEnabled: requirements?.password_encryption_enabled === true,
        resolve,
      }
    })
  }

  async function confirm(): Promise<void> {
    const request = pending.value
    if (!request || verifying.value) return

    if (method.value === 'password' && !password.value) {
      error.value = '请输入登录密码'
      return
    }
    if (method.value === '2fa' && !code.value.trim()) {
      error.value = '请输入两步验证码'
      return
    }

    verifying.value = true
    error.value = ''
    try {
      const body: Record<string, unknown> = {
        method: method.value,
        scope: request.operation.scope,
        ...(request.operation.context ? { context: request.operation.context } : {}),
      }
      if (method.value === 'password') body.password = password.value
      if (method.value === '2fa') body.code = code.value.trim()

      const res = await api.post<{
        success: boolean
        data?: SecurityProof
        message?: string
      }>('/api/verify', body)

      const proof = res.data
      if (!proof?.proof_token) throw new Error(res.message || '验证失败，请重试')

      if (method.value === 'password' && password.value) rememberedPassword.value = password.value
      pending.value = null
      request.resolve(proof.proof_token)
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : '验证失败，请重试'
    } finally {
      verifying.value = false
    }
  }

  function cancel(): void {
    pending.value?.resolve(null)
    pending.value = null
    error.value = ''
  }

  /** 供 api 请求使用的请求头。 */
  function proofHeaders(proof: string): Record<string, string> {
    return { 'X-Security-Proof': proof }
  }

  return {
    pending,
    method,
    password,
    code,
    error,
    verifying,
    requestProof,
    confirm,
    cancel,
    proofHeaders,
  }
})
