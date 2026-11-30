<script setup lang="ts">
import { ref, watch } from 'vue'

import AppButton from '@/components/ui/AppButton.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { normalizeUserSettings, parseUserSettings } from '@/lib/user-settings'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const saving = ref(false)
const recordIpLog = ref(Boolean(parseUserSettings(auth.user?.setting).record_ip_log))

watch(
  () => auth.user?.setting,
  () => {
    recordIpLog.value = Boolean(parseUserSettings(auth.user?.setting).record_ip_log)
  }
)

async function save() {
  saving.value = true
  try {
    await api.put('/api/user/setting', {
      ...normalizeUserSettings(auth.user?.setting),
      record_ip_log: recordIpLog.value,
    })
    await auth.fetchSelf()
    toast.success('隐私设置已保存')
  } catch (error) {
    toastFromError(error, '保存隐私设置失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <p class="text-sm font-semibold">记录 IP 地址</p>
      <p class="mt-1 text-xs text-muted-foreground">控制使用日志与错误日志中是否记录 IP 地址</p>
    </div>
    <div class="flex items-center justify-between gap-4">
      <span class="text-xs">记录 IP 地址</span>
      <AppSwitch v-model="recordIpLog" :disabled="saving" />
    </div>
    <div class="flex justify-end">
      <AppButton size="sm" :loading="saving" @click="save">保存设置</AppButton>
    </div>
  </div>
</template>
