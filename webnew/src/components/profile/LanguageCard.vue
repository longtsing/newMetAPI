<script setup lang="ts">
import { computed, ref } from 'vue'
import { Languages } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { api } from '@/lib/api'
import { mergeUserSettings, parseUserSettings } from '@/lib/user-settings'
import { toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const saving = ref(false)
const languages = [
  { label: '简体中文', value: 'zh-CN' },
  { label: 'English', value: 'en' },
  { label: '日本語', value: 'ja' },
  { label: '한국어', value: 'ko' },
]
const language = ref(parseUserSettings(auth.user?.setting).language || 'zh-CN')
const changed = computed(() => language.value !== (parseUserSettings(auth.user?.setting).language || 'zh-CN'))

async function save() {
  saving.value = true
  try {
    await api.put('/api/user/self', { language: language.value })
    auth.refreshUser({ setting: mergeUserSettings(auth.user?.setting, { language: language.value }) })
    location.reload()
  } catch (error) {
    toastFromError(error, '保存语言偏好失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="card-surface p-5">
    <div class="flex items-center gap-2">
      <Languages class="size-4 text-primary" />
      <p class="text-sm font-semibold">语言偏好</p>
    </div>
    <p class="mt-1 text-xs text-muted-foreground">设置控制台与文档默认显示语言。</p>
    <div class="mt-4 flex items-center gap-2">
      <select v-model="language" class="w-48 rounded-lg border border-border bg-background px-3 py-2 text-sm">
        <option v-for="item in languages" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
      <AppButton size="sm" :loading="saving" :disabled="!changed" @click="save">保存</AppButton>
    </div>
  </div>
</template>
