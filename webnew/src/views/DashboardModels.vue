<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { LayoutDashboard } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import AreaChart from '@/components/ui/AreaChart.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatCompact, formatCurrencyFromUSD, formatNumber, formatQuota, quotaToAmount } from '@/lib/format'

interface QuotaItem {
  created_at: number
  model_name?: string
  quota?: number
  count?: number
  token_used?: number
}

const range = ref('7')
const items = ref<QuotaItem[]>([])
const loading = ref(false)

const tabs = [
  { key: '7', label: '近 7 天' },
  { key: '30', label: '近 30 天' },
  { key: '90', label: '近 90 天' },
]

const modelStats = computed(() => {
  const map = new Map<string, { model: string; quota: number; count: number; tokens: number }>()
  items.value.forEach((item) => {
    const name = item.model_name || '未知模型'
    const entry = map.get(name) ?? { model: name, quota: 0, count: 0, tokens: 0 }
    entry.quota += item.quota ?? 0
    entry.count += item.count ?? 0
    entry.tokens += item.token_used ?? 0
    map.set(name, entry)
  })
  return [...map.values()].sort((a, b) => b.quota - a.quota)
})

const totalQuota = computed(() => modelStats.value.reduce((sum, item) => sum + item.quota, 0) || 1)
const totalCount = computed(() => modelStats.value.reduce((sum, item) => sum + item.count, 0))
const totalTokens = computed(() => modelStats.value.reduce((sum, item) => sum + item.tokens, 0))

const topModels = computed(() => modelStats.value.slice(0, 8))

const dailySeries = computed(() => {
  const days = Number(range.value)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const keys: { key: string; label: string }[] = []
  const values = new Map<string, number>()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getTime() - offset * 86400_000)
    const key = day.toDateString()
    keys.push({
      key,
      label: `${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`,
    })
  }
  items.value.forEach((item) => {
    const date = new Date(item.created_at < 1e12 ? item.created_at * 1000 : item.created_at)
    const key = new Date(date.getFullYear(), date.getMonth(), date.getDate()).toDateString()
    if (values.has(key) || keys.some((k) => k.key === key)) {
      values.set(key, (values.get(key) ?? 0) + (item.quota ?? 0))
    }
  })
  return {
    labels: keys.map((k) => k.label),
    values: keys.map((k) => quotaToAmount(values.get(k.key) ?? 0)),
  }
})

async function load() {
  loading.value = true
  const days = Number(range.value)
  const end = Math.floor(new Date().setHours(23, 59, 59, 999) / 1000)
  const start = Math.floor(new Date(new Date().setHours(0, 0, 0, 0) - (days - 1) * 86400_000).getTime() / 1000)
  try {
    const res = await api.get<{ success: boolean; data?: QuotaItem[] }>('/api/data/self', {
      start_timestamp: start,
      end_timestamp: end,
      default_time: 'day',
    })
    items.value = Array.isArray(res.data) ? res.data : []
  } catch {
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(range, load)
onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="用量分析" description="按模型维度拆解额度消耗与请求结构" :icon="LayoutDashboard">
      <template #actions>
        <AppTabs v-model="range" :items="tabs" />
        <AppButton size="sm" variant="outline" @click="load">刷新</AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 sm:grid-cols-3">
      <AppCard>
        <p class="text-xs text-muted-foreground">区间消费</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatQuota(totalQuota) }}</p>
        <p class="mt-1 text-[11px] text-muted-foreground">按模型汇总金额</p>
      </AppCard>
      <AppCard>
        <p class="text-xs text-muted-foreground">请求次数</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatNumber(totalCount) }}</p>
        <p class="mt-1 text-[11px] text-muted-foreground">成功计费请求</p>
      </AppCard>
      <AppCard>
        <p class="text-xs text-muted-foreground">Token 用量</p>
        <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatCompact(totalTokens) }}</p>
        <p class="mt-1 text-[11px] text-muted-foreground">输入 + 输出</p>
      </AppCard>
    </div>

    <div class="grid gap-4 xl:grid-cols-5">
      <div class="card-surface p-5 xl:col-span-3">
        <p class="text-sm font-semibold">每日消费</p>
        <p class="mt-0.5 text-xs text-muted-foreground">按自然日统计额度消耗</p>
        <div class="mt-4">
          <AreaChart
            :values="dailySeries.values"
            :labels="dailySeries.labels"
            :height="200"
            :format="(value: number) => formatCurrencyFromUSD(value, { digitsLarge: 2, digitsSmall: 3, abbreviate: false })"
          />
        </div>
      </div>

      <div class="card-surface p-5 xl:col-span-2">
        <div class="flex items-center justify-between">
          <p class="text-sm font-semibold">模型占比</p>
          <span class="text-[11px] text-muted-foreground">Top {{ topModels.length }}</span>
        </div>
        <div v-if="topModels.length" class="mt-4 space-y-3">
          <div v-for="(model, index) in topModels" :key="model.model">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="truncate font-medium">{{ model.model }}</span>
              <span class="shrink-0 tabular-nums text-muted-foreground">{{ formatQuota(model.quota) }}</span>
            </div>
            <div class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full"
                :style="{
                  width: `${Math.max((model.quota / totalQuota) * 100, 2)}%`,
                  background: `var(--chart-${(index % 5) + 1})`,
                }"
              />
            </div>
          </div>
        </div>
        <p v-else class="mt-6 text-xs text-muted-foreground">该区间暂无消费记录。</p>
      </div>
    </div>

    <div class="card-surface overflow-hidden p-0">
      <div class="flex items-center justify-between border-b border-border px-5 py-3.5">
        <p class="text-sm font-semibold">模型明细</p>
        <span class="text-[11px] text-muted-foreground">共 {{ modelStats.length }} 个模型</span>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="px-5 py-2.5 text-left font-medium">模型</th>
              <th class="px-5 py-2.5 text-right font-medium">请求数</th>
              <th class="px-5 py-2.5 text-right font-medium">Token</th>
              <th class="px-5 py-2.5 text-right font-medium">消费额度</th>
              <th class="px-5 py-2.5 text-right font-medium">占比</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5" class="px-5 py-10 text-center text-xs text-muted-foreground">正在加载…</td>
            </tr>
            <tr
              v-for="model in modelStats"
              :key="model.model"
              class="border-t border-border/70 hover:bg-accent/40"
            >
              <td class="px-5 py-3 font-medium">{{ model.model }}</td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatNumber(model.count) }}</td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">{{ formatCompact(model.tokens) }}</td>
              <td class="px-5 py-3 text-right tabular-nums">{{ formatQuota(model.quota) }}</td>
              <td class="px-5 py-3 text-right tabular-nums text-muted-foreground">
                {{ ((model.quota / totalQuota) * 100).toFixed(1) }}%
              </td>
            </tr>
            <tr v-if="!loading && !modelStats.length">
              <td colspan="5" class="px-5 py-10 text-center text-xs text-muted-foreground">暂无数据</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
