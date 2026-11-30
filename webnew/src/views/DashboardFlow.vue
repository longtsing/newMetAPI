<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Activity, Boxes, Coins, Send, Workflow } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import StatCard from '@/components/ui/StatCard.vue'
import { api } from '@/lib/api'
import { formatCompact, formatNumber, formatQuota } from '@/lib/format'
import { toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface FlowItem {
  user_id?: number
  username?: string
  node_name?: string
  use_group?: string
  token_id?: number
  token_name?: string
  channel_id?: number
  channel_name?: string
  model_name?: string
  token_used?: number
  count?: number
  quota?: number
}

interface FlowRow {
  name: string
  quota: number
  tokens: number
  count: number
}

const auth = useAuthStore()
const range = ref('7')
const loading = ref(false)
const items = ref<FlowItem[]>([])
const stage = ref('model')

const rangeTabs = [
  { key: '7', label: '近 7 天' },
  { key: '30', label: '近 30 天' },
  { key: '90', label: '近 90 天' },
]

const stageTabs = [
  { key: 'user', label: '用户' },
  { key: 'node', label: '节点' },
  { key: 'token', label: '密钥' },
  { key: 'group', label: '分组' },
  { key: 'model', label: '模型' },
  { key: 'channel', label: '渠道' },
]

const totalQuota = computed(() => items.value.reduce((sum, item) => sum + (item.quota ?? 0), 0))
const totalTokens = computed(() => items.value.reduce((sum, item) => sum + (item.token_used ?? 0), 0))
const totalRequests = computed(() => items.value.reduce((sum, item) => sum + (item.count ?? 0), 0))

function nameOf(item: FlowItem): string {
  const value =
    stage.value === 'user'
      ? item.username || (item.user_id ? `用户 ${item.user_id}` : '')
      : stage.value === 'node'
        ? item.node_name
        : stage.value === 'token'
          ? item.token_name || (item.token_id ? `密钥 ${item.token_id}` : '')
          : stage.value === 'group'
            ? item.use_group
            : stage.value === 'model'
              ? item.model_name
              : item.channel_name || (item.channel_id ? `渠道 ${item.channel_id}` : '')
  return value || '未分类'
}

const rows = computed<FlowRow[]>(() => {
  const map = new Map<string, FlowRow>()
  items.value.forEach((item) => {
    const name = nameOf(item)
    const row = map.get(name) ?? { name, quota: 0, tokens: 0, count: 0 }
    row.quota += item.quota ?? 0
    row.tokens += item.token_used ?? 0
    row.count += item.count ?? 0
    map.set(name, row)
  })
  return [...map.values()].sort((a, b) => b.quota - a.quota)
})

const maxQuota = computed(() => Math.max(rows.value[0]?.quota ?? 0, 1))
const stageLabel = computed(() => stageTabs.find((tab) => tab.key === stage.value)?.label ?? '')

async function load() {
  loading.value = true
  const days = Number(range.value)
  const end = Math.floor(Date.now() / 1000)
  const start = end - days * 86400
  try {
    const endpoint = auth.isAdmin ? '/api/data/flow' : '/api/data/flow/self'
    const res = await api.get<{ success?: boolean; data?: FlowItem[] }>(endpoint, {
      start_timestamp: start,
      end_timestamp: end,
      default_time: 'day',
    })
    items.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    items.value = []
    toastFromError(error, '加载流量数据失败')
  } finally {
    loading.value = false
  }
}

watch(range, load)
onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="流量分析" description="用户、节点、密钥、分组、模型与渠道的调用链路" :icon="Workflow">
      <template #actions>
        <AppTabs v-model="range" :items="rangeTabs" />
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">刷新</AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 sm:grid-cols-3">
      <StatCard label="消费额度" :value="formatQuota(totalQuota)" hint="区间内总消耗" :icon="Coins" accent="var(--chart-1)" />
      <StatCard label="请求次数" :value="formatNumber(totalRequests)" hint="成功计费请求" :icon="Send" accent="var(--chart-2)" />
      <StatCard label="Token 用量" :value="formatCompact(totalTokens)" hint="输入 + 输出" :icon="Activity" accent="var(--chart-3)" />
    </div>

    <div class="card-surface overflow-hidden p-0">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p class="text-sm font-semibold">链路维度</p>
          <p class="mt-0.5 text-xs text-muted-foreground">按当前维度聚合流量，链路阶段按请求经过的顺序排列。</p>
        </div>
        <AppTabs v-model="stage" :items="stageTabs" />
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="px-5 py-2.5 text-left font-medium">{{ stageLabel }}</th>
              <th class="px-5 py-2.5 text-right font-medium">请求数</th>
              <th class="px-5 py-2.5 text-right font-medium">Token</th>
              <th class="px-5 py-2.5 text-right font-medium">消费额度</th>
              <th class="px-5 py-2.5 text-left font-medium">占比</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5" class="px-5 py-10 text-center text-xs text-muted-foreground">正在加载…</td>
            </tr>
            <tr v-for="row in rows.slice(0, 20)" :key="row.name" class="border-t border-border/70 hover:bg-accent/40">
              <td class="px-5 py-3 font-medium">
                <div class="flex items-center gap-2">
                  <Boxes class="size-3.5 shrink-0 text-muted-foreground" />
                  <span class="truncate">{{ row.name }}</span>
                </div>
              </td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatNumber(row.count) }}</td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatCompact(row.tokens) }}</td>
              <td class="px-5 py-3 text-right tabular-nums">{{ formatQuota(row.quota) }}</td>
              <td class="px-5 py-3">
                <div class="flex items-center gap-2">
                  <div class="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <div class="h-full rounded-full bg-primary" :style="{ width: `${Math.max((row.quota / maxQuota) * 100, 2)}%` }" />
                  </div>
                  <AppBadge variant="outline">{{ ((row.quota / (totalQuota || 1)) * 100).toFixed(1) }}%</AppBadge>
                </div>
              </td>
            </tr>
            <tr v-if="!loading && !rows.length">
              <td colspan="5" class="px-5 py-10 text-center text-xs text-muted-foreground">该区间暂无流量数据。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
