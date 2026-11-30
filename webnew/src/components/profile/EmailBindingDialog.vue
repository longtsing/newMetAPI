<script setup lang="ts">
import { computed, ref } from 'vue'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const auth = useAuthStore()
const security = useSecurityStore()
const email = ref('')
const flowToken = ref('')
const newCode = ref('')
const oldCode = ref('')
const oldEmailRequired = ref(false)
const busy = ref(false)

function reset() {
  email.value = ''
  flowToken.value = ''
  newCode.value = ''
  oldCode.value = ''
  oldEmailRequired.value = false
}

async function proofHeaders() {
  const proof = await security.requestProof({
    scope: 'account.binding.bind',
    title: '邮箱绑定验证',
    description: '绑定或更换邮箱前需要完成安全验证。',
  })
  return proof ? security.proofHeaders(proof) : null
}

async function start() {
  if (!email.value.trim()) {
    toast.error('请输入邮箱地址')
    return
  }
  busy.value = true
  try {
    const headers = await proofHeaders()
    if (!headers) return
    const res = await api.post<{
      success?: boolean
      message?: string
      data?: { flow_token?: string; old_email_required?: boolean }
    }>(
      '/api/oauth/email/bind/start',
      { email: email.value.trim() },
      { headers }
    )
    flowToken.value = res.data?.flow_token ?? ''
    oldEmailRequired.value = !!res.data?.old_email_required
    if (!flowToken.value) throw new Error(res.message || '绑定流程启动失败')
    toast.success('验证码已发送')
  } catch (error) {
    toastFromError(error, '启动邮箱绑定失败')
  } finally {
    busy.value = false
  }
}

async function resend() {
  if (!flowToken.value) return
  busy.value = true
  try {
    const headers = await proofHeaders()
    if (!headers) return
    await api.post('/api/oauth/email/bind/resend', { flow_token: flowToken.value }, { headers })
    toast.success('验证码已重新发送')
  } catch (error) {
    toastFromError(error, '发送验证码失败')
  } finally {
    busy.value = false
  }
}

async function confirm() {
  if (!flowToken.value || !newCode.value.trim()) {
    toast.error('请填写新邮箱验证码')
    return
  }
  busy.value = true
  try {
    const headers = await proofHeaders()
    if (!headers) return
    await api.post(
      '/api/oauth/email/bind',
      {
        flow_token: flowToken.value,
        new_code: newCode.value.trim(),
        old_code: oldCode.value.trim() || undefined,
      },
      { headers }
    )
    toast.success('邮箱绑定成功')
    await auth.fetchSelf()
    reset()
    open.value = false
  } catch (error) {
    toastFromError(error, '邮箱绑定失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppDialog v-model="open" title="绑定邮箱" size="md" @update:model-value="(value) => !value && reset()">
    <div class="space-y-4">
      <div class="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
        当前邮箱：{{ auth.user?.email || '未绑定' }}
      </div>
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">新邮箱</span>
        <input v-model="email" type="email" :disabled="!!flowToken" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      </label>

      <div class="flex gap-2">
        <AppButton size="sm" :loading="busy" :disabled="!!flowToken" @click="start">发送验证码</AppButton>
        <AppButton size="sm" variant="outline" :loading="busy" :disabled="!flowToken" @click="resend">重新发送</AppButton>
      </div>

      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">新邮箱验证码</span>
        <input v-model="newCode" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <label v-if="oldEmailRequired" class="block">
        <span class="mb-1.5 block text-xs font-medium">原邮箱验证码</span>
        <input v-model="oldCode" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      </label>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton :loading="busy" :disabled="!flowToken" @click="confirm">确认绑定</AppButton>
    </template>
  </AppDialog>
</template>
