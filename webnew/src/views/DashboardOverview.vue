<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Activity, ArrowUpRight, Coins, FileText, KeyRound, Plus, Send, Sparkles, Zap } from 'lucide-vue-next'

import AreaChart from '@/components/ui/AreaChart.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import StatCard from '@/components/ui/StatCard.vue'
import { api } from '@/lib/api'
import { formatCurrencyFromUSD, formatNumber, formatQuota, quotaToAmount } from '@/lib/format'
import { copyText } from '@/lib/utils'
import { toast } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

interface QuotaItem {
  created_at: number
  model_name?: string
  quota?: number
  count?: number
  token_used?: number
}

interface Notice {
  id?: number
  title?: string
  content?: string
  publish_date?: string
  timestamp?: number
}

const auth = useAuthStore()
const system = useSystemStore()
const items = ref<QuotaItem[]>([])
const notices = ref<Notice[]>([])
const modelCount = ref(0)
const loading = ref(true)

const days = 14

const dayKeys = computed(() => {
  const result: { key: string; label: string; start: number }[] = []
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getTime() - offset * 86400_000)
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
    const label = `${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
    result.push({ key, label, start: day.getTime() })
  }
  return result
})

const dailyQuota = computed(() => {
  const map = new Map<string, number>()
  items.value.forEach((item) => {
    const date = new Date(item.created_at < 1e12 ? item.created_at * 1000 : item.created_at)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    map.set(key, (map.get(key) ?? 0) + (item.quota ?? 0))
  })
  return dayKeys.value.map((day) => map.get(day.key) ?? 0)
})

const chartValues = computed(() => dailyQuota.value.map((quota) => quotaToAmount(quota)))
const chartLabels = computed(() => dayKeys.value.map((day) => day.label))

const periodQuota = computed(() => dailyQuota.value.reduce((sum, value) => sum + value, 0))
const periodRequests = computed(() => items.value.reduce((sum, item) => sum + (item.count ?? 0), 0))
const periodTokens = computed(() => items.value.reduce((sum, item) => sum + (item.token_used ?? 0), 0))

const quota = computed(() => auth.user?.quota ?? 0)
const usedQuota = computed(() => auth.user?.used_quota ?? 0)
const requestCount = computed(() => auth.user?.request_count ?? 0)

const configuredServerAddress = computed(() => {
  const status = system.status as unknown as Record<string, unknown> | null
  const configured = status?.server_address ?? status?.serverAddress
  return typeof configured === 'string' && configured.trim() ? configured.trim() : ''
})
const baseUrl = computed(() => configuredServerAddress.value || (typeof window !== 'undefined' ? window.location.origin : ''))
const snippet = computed(
  () => `curl ${baseUrl.value}/v1/chat/completions \\
  -H "Authorization: Bearer sk-your-key" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"你好"}]}'`
)

const quickLinks = [
  { title: '创建 API 密钥', desc: '设置额度与可用模型', url: '/keys', icon: KeyRound },
  { title: '打开实验场', desc: '在线试跑模型效果', url: '/playground', icon: Sparkles },
  { title: '查看使用日志', desc: '逐条核对调用明细', url: '/usage-logs', icon: FileText },
  { title: '充值额度', desc: '兑换码或在线充值', url: '/wallet', icon: Coins },
]

async function load() {
  loading.value = true
  const end = Math.floor(new Date().setHours(23, 59, 59, 999) / 1000)
  const start = Math.floor(new Date(new Date().setHours(0, 0, 0, 0) - (days - 1) * 86400_000).getTime() / 1000)
  try {
    const [dataRes, noticeRes, modelsRes] = await Promise.allSettled([
      api.get<{ success: boolean; data?: QuotaItem[] }>('/api/data/self', {
        start_timestamp: start,
        end_timestamp: end,
        default_time: 'day',
      }),
      api.get<{ success: boolean; data?: Notice[] | string }>('/api/notice'),
      api.get<{ success: boolean; data?: string[] }>('/api/user/models'),
    ])
    if (dataRes.status === 'fulfilled' && Array.isArray(dataRes.value.data)) {
      items.value = dataRes.value.data
    }
    if (noticeRes.status === 'fulfilled') {
      const noticeData = noticeRes.value.data
      if (Array.isArray(noticeData)) notices.value = noticeData
      else if (typeof noticeData === 'string' && noticeData.trim()) {
        notices.value = [{ content: noticeData }]
      }
    }
    if (modelsRes.status === 'fulfilled' && Array.isArray(modelsRes.value.data)) {
      modelCount.value = modelsRes.value.data.length
    }
  } finally {
    loading.value = false
  }
}

async function copySnippet() {
  const ok = await copyText(snippet.value)
  if (ok) toast.success('示例已复制')
  else toast.error('复制失败')
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="概览"
      description="账号额度、调用趋势与接入信息一览"
      :icon="Activity"
    >
      <template #actions>
        <AppButton variant="outline" size="sm" @click="load">刷新</AppButton>
        <AppButton size="sm" @click="$router.push('/keys')">
          <Plus class="size-3.5" /> 新建密钥
        </AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="可用余额"
        :value="formatQuota(quota)"
        :hint="`累计充值 ${formatQuota(quota + usedQuota)}`"
        :icon="Coins"
        accent="var(--chart-1)"
      />
      <StatCard
        label="已用额度"
        :value="formatQuota(usedQuota)"
        :hint="`近 ${days} 天消费 ${formatQuota(periodQuota)}`"
        :icon="Zap"
        accent="var(--chart-4)"
      />
      <StatCard
        label="累计请求"
        :value="formatNumber(requestCount)"
        :hint="`近 ${days} 天 ${formatNumber(periodRequests)} 次`"
        :icon="Send"
        accent="var(--chart-2)"
      />
      <StatCard
        label="可用模型"
        :value="formatNumber(modelCount)"
        hint="按当前账号分组可见"
        :icon="Sparkles"
        accent="var(--chart-3)"
      />
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <div class="card-surface p-5 xl:col-span-2">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-sm font-semibold">额度消耗趋势</p>
            <p class="mt-0.5 text-xs text-muted-foreground">近 {{ days }} 天，共消耗 {{ formatQuota(periodQuota) }}</p>
          </div>
          <AppBadge variant="outline">{{ formatNumber(periodTokens) }} tokens</AppBadge>
        </div>
        <div class="mt-5">
          <AreaChart
            :values="chartValues"
            :labels="chartLabels"
            :height="200"
            :format="(value: number) => formatCurrencyFromUSD(value, { digitsLarge: 2, digitsSmall: 3, abbreviate: false })"
          />
        </div>
      </div>

      <div class="card-surface flex flex-col p-5">
        <p class="text-sm font-semibold">接口接入信息</p>
        <p class="mt-0.5 text-xs text-muted-foreground">兼容 OpenAI SDK，替换 Base URL 即可</p>

        <div class="mt-4 space-y-3">
          <div>
            <p class="text-[11px] text-muted-foreground">Base URL</p>
            <p class="mt-1 truncate rounded-lg border border-border bg-muted/50 px-2.5 py-2 font-mono text-xs">
              {{ baseUrl }}/v1
            </p>
          </div>
          <div>
            <p class="text-[11px] text-muted-foreground">调用示例</p>
            <pre class="mt-1 max-h-40 overflow-auto rounded-lg border border-border bg-muted/50 p-2.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground"><code>{{ snippet }}</code></pre>
          </div>
        </div>

        <div class="mt-4 flex gap-2">
          <AppButton size="sm" variant="outline" block @click="copySnippet">复制示例</AppButton>
          <AppButton size="sm" block @click="$router.push('/keys')">
            获取密钥 <ArrowUpRight class="size-3.5" />
          </AppButton>
        </div>
      </div>
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <div class="card-surface p-5 xl:col-span-2">
        <p class="text-sm font-semibold">站点公告</p>
        <div v-if="notices.length" class="mt-3 space-y-2">
          <div v-for="(notice, index) in notices.slice(0, 4)" :key="notice.id ?? index" class="rounded-xl border border-border/70 px-3.5 py-3">
            <div class="flex items-center gap-2">
              <p class="text-sm font-medium">{{ notice.title || '站点公告' }}</p>
              <span class="ml-auto text-[11px] text-muted-foreground">{{ notice.publish_date }}</span>
            </div>
            <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {{ (notice.content ?? '').replace(/<[^>]+>/g, '') }}
            </p>
          </div>
        </div>
        <p v-else class="mt-6 text-xs text-muted-foreground">暂无公告。</p>
      </div>

      <div class="card-surface p-5">
        <p class="text-sm font-semibold">快捷入口</p>
        <div class="mt-3 grid gap-2">
          <button
            v-for="link in quickLinks"
            :key="link.url"
            class="flex items-center gap-3 rounded-xl border border-border/70 px-3 py-2.5 text-left transition-colors hover:bg-accent/60"
            @click="$router.push(link.url)"
          >
            <component :is="link.icon" class="size-4 text-muted-foreground" />
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">{{ link.title }}</p>
              <p class="text-[11px] text-muted-foreground">{{ link.desc }}</p>
            </div>
            <ArrowUpRight class="size-3.5 text-muted-foreground" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
