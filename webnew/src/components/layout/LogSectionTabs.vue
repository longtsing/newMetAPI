<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()

const tabs = [
  { key: 'common', label: '使用日志', url: '/usage-logs/common' },
  { key: 'drawing', label: '绘图日志', url: '/usage-logs/drawing' },
  { key: 'task', label: '任务日志', url: '/usage-logs/task' },
  { key: 'audit', label: '审计日志', url: '/usage-logs/audit' },
]

const active = computed(() => {
  const path = route.path
  return tabs.find((tab) => tab.url === path)?.key ?? 'common'
})
</script>

<template>
  <div class="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/30 p-1">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
      :class="active === tab.key ? 'bg-accent text-accent-foreground shadow-sm' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'"
      @click="router.push(tab.url)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>
