<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowDownRight,
  ArrowUpRight,
  Crown,
  Minus,
  Radio,
  TrendingUp,
  Trophy,
} from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppSpinner from '@/components/ui/AppSpinner.vue'
import AreaChart from '@/components/ui/AreaChart.vue'
import { api } from '@/lib/api'
import { formatCompact, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

type Period = 'today' | 'week' | 'month' | 'year'

interface ModelRanking {
  rank: number
  model_name: string
  vendor: string
  category: string
  total_tokens: number
  share: number
  growth_pct: number
}

interface VendorRanking {
  rank: number
  vendor: string
  total_tokens: number
  share: number
  growth_pct: number
  models_count: number
  top_model: string
}

interface Mover {
  model_name: string
  vendor: string
  rank_delta: number
  current_rank: number
  growth_pct: number
}

interface HistoryPoint {
  label: string
  model?: string
  vendor?: string
  tokens?: number
  share?: number
}

interface RankingSnapshot {
  models: ModelRanking[]
  vendors: VendorRanking[]
  top_movers: Mover[]
  top_droppers: Mover[]
  models_history: { points: HistoryPoint[] }
  vendor_share_history: { points: HistoryPoint[] }
}

const route = useRoute()
const router = useRouter()
const validPeriods: Period[] = ['today', 'week', 'month', 'year']
const initial = String(route.query.period ?? '') as Period
const period = ref<Period>(validPeriods.includes(initial) ? initial : 'week')

const snapshot = ref<RankingSnapshot | null>(null)
const loading = ref(true)
const error = ref('')

const periodOptions: { value: Period; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'week', label: '本周' },
  { value: 'month', label: '本月' },
  { value: 'year', label: '全年' },
]

const totalTokens = computed(() =>
  (snapshot.value?.models ?? []).reduce((sum, item) => sum + item.total_tokens, 0)
)

const topModel = computed(() => snapshot.value?.models?.[0] ?? null)
const topVendor = computed(() => snapshot.value?.vendors?.[0] ?? null)

const trendPoints = computed(() => {
  const points = snapshot.value?.models_history?.points ?? []
  const buckets = new Map<string, number>()
  points.forEach((point) => {
    buckets.set(point.label, (buckets.get(point.label) ?? 0) + (point.tokens ?? 0))
  })
  return [...buckets.entries()].map(([label, value]) => ({ label, value }))
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get<{ success?: boolean; data?: RankingSnapshot }>(
      '/api/rankings',
      { period: period.value },
      { skipAuthHandler: true }
    )
    snapshot.value = res.data ?? null
    if (!res.data) error.value = '后端暂未返回排行榜数据'
  } catch (err) {
    snapshot.value = null
    error.value = err instanceof Error ? err.message : '加载排行榜失败'
  } finally {
    loading.value = false
  }
}

onMounted(load)

watch(period, (next) => {
  void router.replace({ path: '/rankings', query: { period: next } })
  void load()
})

function growthClass(value: number) {
  return value > 0 ? 'text-success' : value < 0 ? 'text-destructive' : 'text-muted-foreground'
}

function growthIcon(value: number) {
  return value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus
}
</script>

<template>
  <PublicLayout>
    <section class="relative overflow-hidden px-4 pt-16 pb-10 sm:px-6">
      <div
        class="pointer-events-none absolute inset-0 -z-10 opacity-20 dark:opacity-10"
        style="background: radial-gradient(ellipse 50% 45% at 15% 20%, oklch(0.72 0.18 250 / 80%) 0%, transparent 70%), radial-gradient(ellipse 40% 35% at 82% 10%, oklch(0.65 0.15 200 / 60%) 0%, transparent 70%)"
      />
      <div class="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-5">
        <div class="max-w-2xl">
          <p class="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] text-muted-foreground">
            <Trophy class="size-3.5 text-primary" /> 实时排行榜
          </p>
          <h1 class="mt-5 text-3xl font-semibold tracking-tight md:text-4xl">模型调用热度，一眼看清</h1>
          <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
            基于网关真实请求统计，按周期展示模型与厂商的 token 用量、份额和变化趋势。
          </p>
        </div>
        <div class="flex items-center gap-1 rounded-xl border border-border bg-background p-1">
          <button
            v-for="item in periodOptions"
            :key="item.value"
            class="rounded-lg px-3.5 py-2 text-xs transition-colors"
            :class="period === item.value ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'"
            @click="period = item.value"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="mx-auto mt-8 grid max-w-6xl gap-3 sm:grid-cols-3">
        <div class="card-surface p-5">
          <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><Radio class="size-3.5" /> 周期内总 token</p>
          <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatCompact(totalTokens) }}</p>
        </div>
        <div class="card-surface p-5">
          <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><Crown class="size-3.5" /> 热门模型</p>
          <p class="mt-2 truncate text-lg font-semibold">{{ topModel?.model_name ?? '—' }}</p>
          <p class="mt-1 text-[11px] text-muted-foreground">份额 {{ ((topModel?.share ?? 0) * 100).toFixed(1) }}%</p>
        </div>
        <div class="card-surface p-5">
          <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><TrendingUp class="size-3.5" /> 领先厂商</p>
          <p class="mt-2 truncate text-lg font-semibold">{{ topVendor?.vendor ?? '—' }}</p>
          <p class="mt-1 text-[11px] text-muted-foreground">{{ topVendor?.models_count ?? 0 }} 个模型有流量</p>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <div v-if="loading" class="card-surface flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <AppSpinner /> 正在加载排行榜…
      </div>
      <div v-else-if="error" class="card-surface px-6 py-16 text-center">
        <p class="text-sm font-medium">无法加载排行榜</p>
        <p class="mt-2 text-xs text-muted-foreground">{{ error }}</p>
        <button class="mt-4 text-xs text-primary hover:underline" @click="load">重新加载</button>
      </div>
      <template v-else-if="snapshot">
        <div class="grid gap-5 lg:grid-cols-5">
          <div class="card-surface p-5 lg:col-span-3">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold">模型排行榜</h2>
              <AppBadge variant="outline">{{ snapshot.models.length }} 个模型</AppBadge>
            </div>
            <div class="mt-4 space-y-3">
              <div
                v-for="item in snapshot.models"
                :key="item.model_name"
                class="rounded-xl border border-border/70 px-4 py-3"
              >
                <div class="flex items-center gap-3">
                  <span
                    class="flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold"
                    :class="item.rank === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'"
                  >
                    {{ item.rank }}
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{{ item.model_name }}</p>
                    <p class="text-[11px] text-muted-foreground">{{ item.vendor }}</p>
                  </div>
                  <div class="text-right">
                    <p class="font-mono text-xs tabular-nums">{{ formatCompact(item.total_tokens) }}</p>
                    <p class="flex items-center justify-end gap-0.5 text-[11px]" :class="growthClass(item.growth_pct)">
                      <component :is="growthIcon(item.growth_pct)" class="size-3" />
                      {{ Math.abs(item.growth_pct).toFixed(0) }}%
                    </p>
                  </div>
                </div>
                <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div class="h-full rounded-full bg-primary" :style="{ width: `${Math.max(item.share * 100, 2)}%` }" />
                </div>
              </div>
              <p v-if="!snapshot.models.length" class="py-10 text-center text-xs text-muted-foreground">
                当前周期暂无调用数据
              </p>
            </div>
          </div>

          <div class="card-surface p-5 lg:col-span-2">
            <h2 class="text-sm font-semibold">份额与趋势</h2>
            <div class="mt-2 text-xs text-muted-foreground">
              Token 用量趋势 · 共 {{ formatNumber(totalTokens) }} tokens
            </div>
            <AreaChart
              class="mt-4"
              :values="trendPoints.map((item) => item.value)"
              :labels="trendPoints.map((item) => item.label)"
              :height="170"
              :format="(value: number) => formatCompact(value)"
              color="var(--chart-1)"
            />
            <div class="mt-5 space-y-3 border-t border-border/70 pt-4">
              <p class="text-xs font-medium">厂商份额</p>
              <div v-for="item in snapshot.vendors" :key="item.vendor" class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span>{{ item.vendor }}</span>
                  <span class="font-mono text-muted-foreground">{{ (item.share * 100).toFixed(1) }}%</span>
                </div>
                <div class="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    class="h-full rounded-full"
                    :class="cn(item.rank === 1 ? 'bg-primary' : 'bg-chart-2')"
                    :style="{ width: `${Math.max(item.share * 100, 2)}%` }"
                  />
                </div>
              </div>
              <p v-if="!snapshot.vendors.length" class="py-4 text-center text-xs text-muted-foreground">暂无厂商数据</p>
            </div>
          </div>
        </div>

        <div v-if="snapshot.top_movers.length || snapshot.top_droppers.length" class="mt-5 grid gap-5 md:grid-cols-2">
          <div class="card-surface p-5">
            <h2 class="flex items-center gap-1.5 text-sm font-semibold text-success">
              <ArrowUpRight class="size-4" /> 上升最快
            </h2>
            <div class="mt-3 space-y-2">
              <div
                v-for="item in snapshot.top_movers"
                :key="`up-${item.model_name}`"
                class="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-xs"
              >
                <span class="truncate">{{ item.model_name }}</span>
                <span class="font-mono text-success">↑ {{ item.rank_delta }} 位 · {{ item.growth_pct.toFixed(0) }}%</span>
              </div>
              <p v-if="!snapshot.top_movers.length" class="py-4 text-center text-muted-foreground">暂无上升数据</p>
            </div>
          </div>
          <div class="card-surface p-5">
            <h2 class="flex items-center gap-1.5 text-sm font-semibold text-destructive">
              <ArrowDownRight class="size-4" /> 下滑最多
            </h2>
            <div class="mt-3 space-y-2">
              <div
                v-for="item in snapshot.top_droppers"
                :key="`down-${item.model_name}`"
                class="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-xs"
              >
                <span class="truncate">{{ item.model_name }}</span>
                <span class="font-mono text-destructive">↓ {{ Math.abs(item.rank_delta) }} 位 · {{ item.growth_pct.toFixed(0) }}%</span>
              </div>
              <p v-if="!snapshot.top_droppers.length" class="py-4 text-center text-muted-foreground">暂无下滑数据</p>
            </div>
          </div>
        </div>
      </template>
    </section>
  </PublicLayout>
</template>
