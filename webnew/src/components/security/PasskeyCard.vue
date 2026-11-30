<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { AlertTriangle, KeyRound } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import {
  buildRegistrationResult,
  isPasskeySupported,
  prepareCredentialCreationOptions,
} from '@/lib/passkey'
import { toast, toastFromError } from '@/lib/toast'
import { useSecurityStore } from '@/stores/security'

interface PasskeyStatus {
  enabled: boolean
  last_used_at?: string | number | null
  backup_eligible?: boolean
  backup_state?: boolean
}

interface RegisterBeginResponse {
  success?: boolean
  message?: string
  data?: { options?: unknown; publicKey?: unknown; flow_token?: string; expires_at?: number }
}

const security = useSecurityStore()

const status = ref<PasskeyStatus | null>(null)
const loading = ref(false)
const busy = ref(false)
const supported = ref(true)
const removeOpen = ref(false)

const enabled = computed(() => !!status.value?.enabled)
const backupBadge = computed<{ label: string; variant: 'success' | 'warning' | 'outline' } | null>(() => {
  const current = status.value
  if (!current || current.backup_eligible === undefined) return null
  if (!current.backup_eligible) return { label: '无备份', variant: 'outline' }
  return current.backup_state
    ? { label: '已备份', variant: 'success' }
    : { label: '未备份', variant: 'warning' }
})

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success: boolean; data?: PasskeyStatus }>('/api/user/passkey')
    status.value = res.data ?? { enabled: false }
  } catch (error) {
    toastFromError(error, '加载 Passkey 状态失败')
  } finally {
    loading.value = false
  }
}

async function register() {
  if (!supported.value || !navigator.credentials) {
    toast.error('当前设备不支持 Passkey')
    return
  }
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: 'passkey.register',
      title: '验证启用 Passkey',
      description: '启用 Passkey 需要重新验证身份。',
    })
    if (!proof) return
    const begin = await api.post<RegisterBeginResponse>(
      '/api/user/passkey/register/begin',
      undefined,
      { headers: security.proofHeaders(proof) }
    )
    const flowToken = begin.data?.flow_token
    if (!flowToken) throw new Error(begin.message || '注册流程初始化失败')
    const options = prepareCredentialCreationOptions(begin.data)
    const credential = await navigator.credentials.create({ publicKey: options })
    const attestation = buildRegistrationResult(credential as PublicKeyCredential | null)
    if (!attestation) throw new Error('Passkey 注册响应无效')
    await api.post('/api/user/passkey/register/finish', {
      flow_token: flowToken,
      credential: attestation,
    })
    toast.success('Passkey 已启用')
    await load()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      toast.error('已取消 Passkey 注册')
    } else {
      toastFromError(error, '启用 Passkey 失败')
    }
  } finally {
    busy.value = false
  }
}

async function remove() {
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: 'passkey.delete',
      title: '验证移除 Passkey',
      description: '移除 Passkey 需要重新验证身份。',
    })
    if (!proof) return
    await api.delete('/api/user/passkey', undefined, { headers: security.proofHeaders(proof) })
    toast.success('Passkey 已移除')
    removeOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '移除 Passkey 失败')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  supported.value = await isPasskeySupported()
  await load()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex items-start gap-3">
        <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <KeyRound class="size-5" />
        </div>
        <div>
          <p class="text-sm font-semibold">Passkey 登录</p>
          <p class="mt-1 text-xs text-muted-foreground">无需输入密码，使用 Passkey 安全登录</p>
          <div class="mt-2 flex flex-wrap items-center gap-1.5">
            <AppBadge :variant="enabled ? 'success' : 'outline'" dot>
              {{ enabled ? '已启用' : '未启用' }}
            </AppBadge>
            <AppBadge v-if="backupBadge" :variant="backupBadge.variant" dot>
              {{ backupBadge.label }}
            </AppBadge>
          </div>
          <p class="mt-2 text-[11px] text-muted-foreground">
            上次使用：{{ status?.last_used_at ? formatDateTime(status.last_used_at) : '尚未使用' }}
          </p>
        </div>
      </div>
      <AppButton v-if="!enabled" size="sm" :loading="busy" :disabled="!supported" @click="register">
        启用 Passkey
      </AppButton>
      <AppButton v-else size="sm" variant="destructive" @click="removeOpen = true">
        移除 Passkey
      </AppButton>
    </div>

    <div v-if="!supported && !enabled" class="flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-[11px] text-muted-foreground">
      <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
      <span>当前设备或浏览器不支持 Passkey，请使用兼容的设备与浏览器。</span>
    </div>

    <AppDialog
      v-model="removeOpen"
      title="移除 Passkey"
      description="移除后下次登录需要使用密码，你可以随时重新启用。"
      size="sm"
    >
      <template #footer>
        <AppButton variant="outline" @click="removeOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="busy" @click="remove">确认移除</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
