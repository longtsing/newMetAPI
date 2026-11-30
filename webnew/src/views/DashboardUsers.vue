<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Coins, Send, Sparkles, Users } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import StatCard from '@/components/ui/StatCard.vue'
import { api } from '@/lib/api'
import { formatCompact, formatCurrencyFromUSD, formatNumber, formatQuota, quotaToAmount } from '@/lib/format'
import { toastFromError } from '@/lib/toast'

interface UserDataItem {
  username?: string
  user_id?: number
  created_at: number
  model_name?: string
  quota?: number
  count?: number
  token_used?: number
}

interface UserRow {
  username: string
  quota: number
  tokens: number
  count: number
  models: Set<string>
}

const range = ref('7')
const keyword = ref('')
const loading = ref(false)
const items = ref<UserDataItem[]>([])

const rangeTabs = [
  { key: '7', label: '近 7 天' },
  { key: '30', label: '近 30 天' },
  { key: '90', label: '近 90 天' },
]

const userRows = computed<UserRow[]>(() => {
  const map = new Map<string, UserRow>()
  items.value.forEach((item) => {
    const username = item.username || (item.user_id ? `用户 ${item.user_id}` : '未知用户')
    const row = map.get(username) ?? {
      username,
      quota: 0,
      tokens: 0,
      count: 0,
      models: new Set<string>(),
    }
    row.quota += item.quota ?? 0
    row.tokens += item.token_used ?? 0
    row.count += item.count ?? 0
    if (item.model_name) row.models.add(item.model_name)
    map.set(username, row)
  })
  const search = keyword.value.trim().toLowerCase()
  return [...map.values()]
    .filter((row) => !search || row.username.toLowerCase().includes(search))
    .sort((a, b) => b.quota - a.quota)
})

const activeUsers = computed(() => userRows.value.length)
const totalQuota = computed(() => userRows.value.reduce((sum, row) => sum + row.quota, 0))
const totalRequests = computed(() => userRows.value.reduce((sum, row) => sum + row.count, 0))
const maxQuota = computed(() => Math.max(userRows.value[0]?.quota ?? 0, 1))

const daily = computed(() => {
  const days = Number(range.value)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const buckets = new Map<string, number>()
  const labels: { key: string; label: string }[] = []
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 86400_000)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    labels.push({ key, label: `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` })
    buckets.set(key, 0)
  }
  items.value.forEach((item) => {
    const date = new Date(item.created_at < 1e12 ? item.created_at * 1000 : item.created_at)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + quotaToAmount(item.quota ?? 0))
  })
  const values = labels.map((label) => buckets.get(label.key) ?? 0)
  const max = Math.max(...values, 0.001)
  return { labels, values, max }
})

async function load() {
  loading.value = true
  const end = Math.floor(Date.now() / 1000)
  const start = end - Number(range.value) * 86400
  try {
    const res = await api.get<{ success?: boolean; data?: UserDataItem[] }>('/api/data/users', {
      start_timestamp: start,
      end_timestamp: end,
    })
    items.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    items.value = []
    toastFromError(error, '加载用户分析失败')
  } finally {
    loading.value = false
  }
}

watch(range, load)
onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="用户分析" description="按用户聚合的消费、请求与模型使用情况" :icon="Users">
      <template #actions>
        <AppTabs v-model="range" :items="rangeTabs" />
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">刷新</AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 sm:grid-cols-3">
      <StatCard label="活跃用户" :value="formatNumber(activeUsers)" hint="区间内有调用的用户" :icon="Users" accent="var(--chart-1)" />
      <StatCard label="用户消费" :value="formatQuota(totalQuota)" hint="所有用户消费合计" :icon="Coins" accent="var(--chart-2)" />
      <StatCard label="请求次数" :value="formatNumber(totalRequests)" hint="成功计费请求" :icon="Send" accent="var(--chart-3)" />
    </div>

    <div class="card-surface p-5">
      <div class="flex items-center justify-between gap-3">
        <div>
          <p class="text-sm font-semibold">每日消费</p>
          <p class="mt-0.5 text-xs text-muted-foreground">单位为展示货币，按自然日聚合</p>
        </div>
        <AppBadge variant="outline">{{ range }} 天</AppBadge>
      </div>
      <div class="mt-5 flex h-40 items-end gap-1.5">
        <div v-for="(value, index) in daily.values" :key="daily.labels[index]?.key" class="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <div class="flex h-32 w-full items-end">
            <div
              class="w-full rounded-t bg-primary/80 transition-all group-hover:bg-primary"
              :style="{ height: `${Math.max((value / daily.max) * 100, 2)}%` }"
              :title="`${daily.labels[index]?.label}: ${formatCurrencyFromUSD(value, { digitsLarge: 2, digitsSmall: 3, abbreviate: false })}`"
            />
          </div>
          <span class="truncate text-[10px] text-muted-foreground">{{ daily.labels[index]?.label }}</span>
        </div>
      </div>
    </div>

    <div class="card-surface overflow-hidden p-0">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p class="text-sm font-semibold">用户明细</p>
          <p class="mt-0.5 text-xs text-muted-foreground">按消费额度降序排列</p>
        </div>
        <input
          v-model="keyword"
          type="search"
          placeholder="搜索用户名"
          class="w-48 rounded-lg border border-border bg-background px-3 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/30"
        />
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="px-5 py-2.5 text-left font-medium">用户</th>
              <th class="px-5 py-2.5 text-left font-medium">使用模型</th>
              <th class="px-5 py-2.5 text-right font-medium">请求数</th>
              <th class="px-5 py-2.5 text-right font-medium">Token</th>
              <th class="px-5 py-2.5 text-right font-medium">消费额度</th>
              <th class="px-5 py-2.5 text-left font-medium">占比</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6" class="px-5 py-10 text-center text-xs text-muted-foreground">正在加载…</td>
            </tr>
            <tr v-for="row in userRows.slice(0, 50)" :key="row.username" class="border-t border-border/70 hover:bg-accent/40">
              <td class="px-5 py-3 font-medium">{{ row.username }}</td>
              <td class="max-w-[240px] px-5 py-3">
                <div class="flex items-center gap-1.5">
                  <Sparkles class="size-3.5 shrink-0 text-muted-foreground" />
                  <span class="truncate text-xs text-muted-foreground">{{ [...row.models].slice(0, 3).join(', ') || '—' }}</span>
                  <AppBadge v-if="row.models.size > 3" variant="secondary">+{{ row.models.size - 3 }}</AppBadge>
                </div>
              </td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatNumber(row.count) }}</td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatCompact(row.tokens) }}</td>
              <td class="px-5 py-3 text-right tabular-nums">{{ formatQuota(row.quota) }}</td>
              <td class="px-5 py-3">
                <div class="flex items-center gap-2">
                  <div class="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                    <div class="h-full rounded-full bg-primary" :style="{ width: `${Math.max((row.quota / maxQuota) * 100, 2)}%` }" />
                  </div>
                  <span class="text-xs tabular-nums text-muted-foreground">{{ ((row.quota / (totalQuota || 1)) * 100).toFixed(1) }}%</span>
                </div>
              </td>
            </tr>
            <tr v-if="!loading && !userRows.length">
              <td colspan="6" class="px-5 py-10 text-center text-xs text-muted-foreground">暂无用户数据。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
