<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ServerCog } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppSpinner from '@/components/ui/AppSpinner.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useSystemStore } from '@/stores/system'

interface InstanceItem {
  node_name?: string
  name?: string
  version?: string
  status?: string
  start_time?: number
  last_active_time?: number
  [key: string]: unknown
}

const system = useSystemStore()
const instances = ref<InstanceItem[]>([])
const loading = ref(true)

const overview = computed(() => {
  const status = system.status ?? {}
  return [
    { label: '系统名称', value: system.systemName },
    { label: '版本', value: system.version },
    { label: '服务地址', value: String(status.server_address ?? window.location.origin) },
    { label: '启动时间', value: formatDateTime(status.start_time as number | undefined) },
    { label: '运行模式', value: status.self_use_mode_enabled ? '自用模式' : '多用户模式' },
    { label: '注册开放', value: status.register_enabled === false ? '已关闭' : '已开放' },
  ]
})

async function load() {
  loading.value = true
  try {
    await system.load(true)
    const res = await api.get<{ success: boolean; data?: InstanceItem[] }>('/api/system-info/instances')
    instances.value = Array.isArray(res.data) ? res.data : []
  } catch {
    instances.value = []
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="系统信息" description="查看实例版本、运行状态与节点信息" :icon="ServerCog">
      <template #actions>
        <AppBadge variant="success" dot>运行中</AppBadge>
      </template>
    </PageHeader>

    <div class="grid gap-4 md:grid-cols-3">
      <AppCard v-for="item in overview.slice(0, 3)" :key="item.label">
        <p class="text-xs text-muted-foreground">{{ item.label }}</p>
        <p class="mt-2 truncate text-lg font-semibold" :title="item.value">{{ item.value }}</p>
      </AppCard>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <AppCard>
        <p class="text-sm font-semibold">运行信息</p>
        <dl class="mt-3 divide-y divide-border text-xs">
          <div v-for="item in overview.slice(3)" :key="item.label" class="flex items-center justify-between py-2.5">
            <dt class="text-muted-foreground">{{ item.label }}</dt>
            <dd class="font-medium">{{ item.value }}</dd>
          </div>
        </dl>
      </AppCard>

      <AppCard :padded="false">
        <div class="flex items-center justify-between border-b border-border px-5 py-3.5">
          <p class="text-sm font-semibold">实例节点</p>
          <span class="text-[11px] text-muted-foreground">{{ instances.length }} 个</span>
        </div>
        <div class="divide-y divide-border">
          <div v-for="(item, index) in instances" :key="index" class="px-5 py-3">
            <div class="flex items-center justify-between">
              <p class="text-sm font-medium">{{ item.node_name || item.name || `节点 ${index + 1}` }}</p>
              <AppBadge variant="success">{{ item.status || '在线' }}</AppBadge>
            </div>
            <p class="mt-0.5 text-[11px] text-muted-foreground">
              版本 {{ item.version || system.version }} · 启动 {{ formatDateTime(item.start_time) }}
            </p>
          </div>
          <div v-if="loading" class="flex items-center justify-center gap-2 px-5 py-10 text-xs text-muted-foreground">
            <AppSpinner :size="14" /> 正在加载实例信息…
          </div>
          <p v-else-if="!instances.length" class="px-5 py-10 text-center text-xs text-muted-foreground">
            当前部署未上报多实例信息。
          </p>
        </div>
      </AppCard>
    </div>
  </div>
</template>
