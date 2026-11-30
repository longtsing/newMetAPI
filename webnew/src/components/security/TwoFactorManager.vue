<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Copy, ShieldCheck, ShieldOff } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { copyText } from '@/lib/utils'
import { useSecurityStore } from '@/stores/security'

interface TwoFAStatus {
  enabled: boolean
  locked?: boolean
}

interface TwoFASetup {
  secret: string
  qr_code_data: string
  backup_codes: string[]
  flow_token: string
  expires_at: number
}

const security = useSecurityStore()

const status = ref<TwoFAStatus | null>(null)
const loading = ref(false)
const busy = ref(false)

const setupOpen = ref(false)
const setupData = ref<TwoFASetup | null>(null)
const verifyCode = ref('')

const disableOpen = ref(false)
const disableConfirm = ref(false)

const backupConfirmOpen = ref(false)
const backupCodesOpen = ref(false)
const backupCodes = ref<string[]>([])

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success: boolean; data?: TwoFAStatus }>('/api/user/2fa/status')
    status.value = res.data ?? { enabled: false }
  } catch (error) {
    toastFromError(error, '加载两步验证状态失败')
  } finally {
    loading.value = false
  }
}

async function beginSetup() {
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: '2fa.setup',
      title: '验证开启两步验证',
      description: '开启两步验证需要重新验证身份。',
    })
    if (!proof) return
    const res = await api.post<{ success: boolean; data?: TwoFASetup; message?: string }>(
      '/api/user/2fa/setup',
      undefined,
      { headers: security.proofHeaders(proof) }
    )
    if (!res.data?.secret) throw new Error(res.message || '初始化失败')
    setupData.value = res.data
    verifyCode.value = ''
    setupOpen.value = true
  } catch (error) {
    toastFromError(error, '初始化失败')
  } finally {
    busy.value = false
  }
}

async function confirmSetup() {
  if (!verifyCode.value.trim() || !setupData.value) {
    toast.error('请输入验证码')
    return
  }
  busy.value = true
  try {
    await api.post('/api/user/2fa/enable', {
      code: verifyCode.value.trim(),
      flow_token: setupData.value.flow_token,
    })
    toast.success('两步验证已开启')
    setupOpen.value = false
    setupData.value = null
    await load()
  } catch (error) {
    toastFromError(error, '开启失败，请检查验证码')
  } finally {
    busy.value = false
  }
}

async function disable() {
  if (!disableConfirm.value) return
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: '2fa.disable',
      title: '验证关闭两步验证',
      description: '关闭两步验证需要重新验证身份。',
    })
    if (!proof) return
    await api.post('/api/user/2fa/disable', {}, { headers: security.proofHeaders(proof) })
    toast.success('两步验证已关闭')
    disableOpen.value = false
    disableConfirm.value = false
    await load()
  } catch (error) {
    toastFromError(error, '关闭失败')
  } finally {
    busy.value = false
  }
}

async function regenerateBackupCodes() {
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: '2fa.backup_codes.regenerate',
      title: '验证重新生成恢复码',
      description: '重新生成恢复码后，所有旧恢复码将立即失效。',
    })
    if (!proof) return
    const res = await api.post<{
      success: boolean
      data?: { backup_codes?: string[] }
      message?: string
    }>('/api/user/2fa/backup_codes', {}, { headers: security.proofHeaders(proof) })
    backupCodes.value = res.data?.backup_codes ?? []
    if (!backupCodes.value.length) throw new Error(res.message || '生成失败')
    backupConfirmOpen.value = false
    backupCodesOpen.value = true
    toast.success('恢复码已重新生成')
  } catch (error) {
    toastFromError(error, '重新生成恢复码失败')
  } finally {
    busy.value = false
  }
}

async function copyTextValue(value: string, label: string) {
  if (await copyText(value)) toast.success(`${label}已复制`)
  else toast.error('复制失败')
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div class="flex items-start gap-3">
        <div
          class="flex size-10 shrink-0 items-center justify-center rounded-xl"
          :class="status?.enabled ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'"
        >
          <ShieldCheck v-if="status?.enabled" class="size-5" />
          <ShieldOff v-else class="size-5" />
        </div>
        <div>
          <p class="text-sm font-semibold">两步验证（2FA）</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ status?.enabled ? '已开启，登录时需要二次验证。' : '未开启，建议为管理员账号开启 2FA。' }}
          </p>
          <AppBadge class="mt-2" :variant="status?.enabled ? 'success' : 'warning'" dot>
            {{ loading ? '检查中' : status?.enabled ? '已开启' : '未开启' }}
          </AppBadge>
        </div>
      </div>
      <AppButton v-if="!status?.enabled" size="sm" :loading="busy" @click="beginSetup">开启</AppButton>
      <AppButton v-else size="sm" variant="outline" @click="disableOpen = true">关闭</AppButton>
    </div>

    <div v-if="status?.enabled" class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5">
      <div>
        <p class="text-xs font-medium">恢复码</p>
        <p class="mt-0.5 text-[11px] text-muted-foreground">验证码不可用时用于恢复账号访问，每个码仅可使用一次</p>
      </div>
      <AppButton size="sm" variant="ghost" :loading="busy" @click="backupConfirmOpen = true">
        <Copy class="size-3.5" /> 重新生成恢复码
      </AppButton>
    </div>

    <AppDialog v-model="setupOpen" title="开启两步验证" description="请用验证器应用扫描下方密钥，并输入 6 位验证码确认。">
      <div v-if="setupData" class="space-y-4">
        <div class="rounded-lg border border-border bg-muted/30 p-3">
          <p class="text-[11px] text-muted-foreground">验证器密钥</p>
          <div class="mt-1 flex items-center justify-between gap-2">
            <p class="break-all font-mono text-xs">{{ setupData.secret }}</p>
            <AppButton variant="ghost" size="icon" title="复制密钥" @click="copyTextValue(setupData.secret, '密钥')">
              <Copy class="size-3.5" />
            </AppButton>
          </div>
          <p v-if="setupData.qr_code_data" class="mt-2 break-all font-mono text-[10px] text-muted-foreground">
            {{ setupData.qr_code_data }}
          </p>
        </div>
        <div v-if="setupData.backup_codes?.length" class="rounded-lg border border-border p-3">
          <p class="mb-2 text-[11px] text-muted-foreground">恢复码（请妥善保存，仅显示一次）</p>
          <div class="flex flex-wrap gap-1.5">
            <code v-for="code in setupData.backup_codes" :key="code" class="rounded bg-muted px-1.5 py-0.5 text-[11px]">{{ code }}</code>
          </div>
          <AppButton size="sm" variant="ghost" class="mt-2" @click="copyTextValue(setupData.backup_codes.join('\n'), '恢复码')">
            <Copy class="size-3.5" /> 复制恢复码
          </AppButton>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">验证码</label>
          <AppInput v-model="verifyCode" inputmode="numeric" placeholder="请输入 6 位验证码" @keydown.enter="confirmSetup" />
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="setupOpen = false">取消</AppButton>
        <AppButton :loading="busy" @click="confirmSetup">确认开启</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="disableOpen" title="关闭两步验证" description="关闭后账号安全性会降低，请谨慎操作。">
      <label class="flex cursor-pointer items-center gap-2 text-xs">
        <input v-model="disableConfirm" type="checkbox" class="size-3.5 accent-primary" />
        我已了解风险，确认关闭两步验证
      </label>
      <template #footer>
        <AppButton variant="outline" @click="disableOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="busy" :disabled="!disableConfirm" @click="disable">确认关闭</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="backupConfirmOpen"
      title="重新生成恢复码"
      description="生成新恢复码后，所有旧恢复码将立即失效。"
      size="sm"
    >
      <template #footer>
        <AppButton variant="outline" @click="backupConfirmOpen = false">取消</AppButton>
        <AppButton :loading="busy" @click="regenerateBackupCodes">生成新恢复码</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="backupCodesOpen"
      title="新的恢复码"
      description="请将恢复码保存在安全的地方，每个恢复码仅可使用一次。"
      size="sm"
    >
      <div class="grid grid-cols-2 gap-2 rounded-lg border border-border p-3">
        <code v-for="code in backupCodes" :key="code" class="rounded bg-muted px-2 py-1.5 text-center font-mono text-xs">{{ code }}</code>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="backupCodesOpen = false">关闭</AppButton>
        <AppButton @click="copyTextValue(backupCodes.join('\n'), '恢复码')">
          <Copy class="size-3.5" /> 复制全部恢复码
        </AppButton>
      </template>
    </AppDialog>
  </div>
</template>
