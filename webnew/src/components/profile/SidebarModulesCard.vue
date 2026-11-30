<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { PanelLeft } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { api } from '@/lib/api'
import { defaultSidebarConfig, parseSidebarConfig, type SidebarConfig } from '@/lib/sidebar-config'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const saving = ref(false)
const config = reactive<SidebarConfig>(defaultSidebarConfig())

const moduleLabels: Record<string, string> = {
  playground: '实验场',
  detail: '数据看板',
  token: 'API 密钥',
  log: '使用日志',
  audit: '审计日志',
  midjourney: '绘图日志',
  task: '任务日志',
  topup: '钱包',
  personal: '个人资料',
  security: '安全与访问',
  channel: '渠道',
  models: '模型',
  redemption: '兑换码',
  user: '用户',
  setting: '系统设置',
  subscription: '订阅',
}

const sectionLabels: Record<string, string> = {
  chat: '实验场',
  console: '通用',
  personal: '个人',
  admin: '管理',
}

function moduleEntries(section: Record<string, boolean>) {
  return Object.entries(section).filter(([key]) => key !== 'enabled')
}

function resetFromUser() {
  Object.keys(config).forEach((key) => delete config[key])
  Object.assign(config, parseSidebarConfig(auth.user?.sidebar_modules))
}

function resetDefault() {
  Object.keys(config).forEach((key) => delete config[key])
  Object.assign(config, defaultSidebarConfig())
  toast.success('已重置为默认配置，点击保存后生效')
}

async function save() {
  saving.value = true
  try {
    const serialized = JSON.stringify(config)
    await api.put('/api/user/self', { sidebar_modules: serialized })
    auth.refreshUser({ sidebar_modules: serialized })
    location.reload()
  } catch (error) {
    toastFromError(error, '保存侧栏配置失败')
  } finally {
    saving.value = false
  }
}

onMounted(resetFromUser)
</script>

<template>
  <div class="card-surface p-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <PanelLeft class="size-4 text-primary" />
        <p class="text-sm font-semibold">侧边栏模块</p>
      </div>
      <div class="flex items-center gap-2">
        <AppButton size="sm" variant="outline" @click="resetDefault">重置默认</AppButton>
        <AppButton size="sm" :loading="saving" @click="save">保存</AppButton>
      </div>
    </div>
    <p class="mt-1 text-xs text-muted-foreground">关闭的模块将从控制台侧栏中隐藏。</p>

    <div class="mt-4 grid gap-3 sm:grid-cols-2">
      <div v-for="(section, sectionKey) in config" :key="sectionKey" class="rounded-lg border border-border p-3">
        <label class="flex items-center justify-between">
          <span class="text-sm font-medium">{{ sectionLabels[sectionKey] ?? sectionKey }}</span>
          <input v-model="section.enabled" type="checkbox" />
        </label>
        <div class="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-2">
          <label v-for="[moduleKey, value] in moduleEntries(section)" :key="moduleKey" class="flex items-center gap-2 text-xs text-muted-foreground">
            <input v-model="section[moduleKey]" type="checkbox" />
            {{ moduleLabels[moduleKey] ?? moduleKey }}
          </label>
        </div>
      </div>
    </div>
  </div>
</template>
