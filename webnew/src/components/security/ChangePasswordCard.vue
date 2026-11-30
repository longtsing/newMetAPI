<script setup lang="ts">
import { computed, ref } from 'vue'
import { KeyRound } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'

const auth = useAuthStore()
const security = useSecurityStore()

const open = ref(false)
const busy = ref(false)
const originalPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')

const hasPassword = computed(() => auth.user?.has_password !== false)

function reset() {
  originalPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
}

async function save() {
  if (hasPassword.value && !originalPassword.value) {
    toast.error('请输入当前密码')
    return
  }
  if (!newPassword.value) {
    toast.error('请输入新密码')
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    toast.error('两次输入的新密码不一致')
    return
  }
  if (hasPassword.value && originalPassword.value === newPassword.value) {
    toast.error('新密码不能与当前密码相同')
    return
  }
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: hasPassword.value ? 'account.password.change' : 'account.password.set',
      context: hasPassword.value ? { original_password: originalPassword.value } : undefined,
      title: hasPassword.value ? '验证修改密码' : '验证设置密码',
      description: '修改账号密码需要重新验证身份。',
    })
    if (!proof) return
    await api.put(
      '/api/user/self',
      {
        password: newPassword.value,
        ...(hasPassword.value ? { original_password: originalPassword.value } : {}),
      },
      { headers: security.proofHeaders(proof) }
    )
    toast.success(hasPassword.value ? '密码已修改' : '密码已设置')
    open.value = false
    reset()
    await auth.fetchSelf()
  } catch (error) {
    toastFromError(error, '修改密码失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-start gap-3">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <KeyRound class="size-5" />
      </div>
      <div>
        <p class="text-sm font-semibold">修改密码</p>
        <p class="mt-1 text-xs text-muted-foreground">
          {{ hasPassword ? '更新登录密码，保障账号安全' : '当前未设置密码，验证身份后可设置登录密码' }}
        </p>
      </div>
    </div>
    <AppButton size="sm" variant="outline" @click="open = true">
      {{ hasPassword ? '修改密码' : '设置密码' }}
    </AppButton>

    <AppDialog
      v-model="open"
      :title="hasPassword ? '修改密码' : '设置密码'"
      :description="`修改账号 ${auth.user?.username || ''} 的登录密码`"
      size="sm"
      @update:model-value="(value) => !value && reset()"
    >
      <div class="space-y-4">
        <div v-if="hasPassword" class="space-y-1.5">
          <label class="text-xs font-medium">当前密码</label>
          <AppInput v-model="originalPassword" type="password" autocomplete="current-password" placeholder="请输入当前密码" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">新密码</label>
          <AppInput v-model="newPassword" type="password" autocomplete="new-password" placeholder="请输入新密码" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">确认新密码</label>
          <AppInput v-model="confirmPassword" type="password" autocomplete="new-password" placeholder="请再次输入新密码" />
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="open = false">取消</AppButton>
        <AppButton :loading="busy" @click="save">{{ hasPassword ? '确认修改' : '确认设置' }}</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
