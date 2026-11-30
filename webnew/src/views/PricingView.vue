<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ArrowRight,
  BookOpen,
  Boxes,
  CircleDollarSign,
  LayoutGrid,
  List,
  Search,
  Sparkles,
  Tag,
} from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSpinner from '@/components/ui/AppSpinner.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { api } from '@/lib/api'
import {
  currencySymbol as currentCurrencySymbol,
  formatBillingCurrencyFromUSD,
  getCurrencyConfig,
} from '@/lib/currency'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

interface PricingVendor {
  id: number
  name: string
  icon?: string
}

interface PricingModel {
  model_name: string
  vendor_id?: number
  vendor_name?: string
  quota_type: number
  model_ratio: number
  model_price?: number
  completion_ratio: number
  enable_groups?: string[]
  supported_endpoint_types?: string[]
  billing_mode?: string
  billing_expr?: string
  description?: string
  tags?: string[]
  capabilities?: string[]
  input_modalities?: string[]
  output_modalities?: string[]
  billing_plugin_variants?: unknown[]
}

interface PricingPayload {
  success?: boolean
  message?: string
  data?: PricingModel[]
  vendors?: PricingVendor[]
  group_ratio?: Record<string, number>
  usable_group?: Record<string, { desc?: string; ratio?: number } | string>
  supported_endpoint?: Record<string, { path?: string; method?: string } | string>
  auto_groups?: string[]
  pricing_version?: string
}

type ViewMode = 'card' | 'table'
type SortMode = 'default' | 'name' | 'priceAsc' | 'priceDesc'
type TokenUnit = 'M' | 'K'
type QuotaTypeFilter = 'all' | 'quantity' | 'request'

const auth = useAuthStore()
const system = useSystemStore()
const payload = ref<PricingPayload | null>(null)
const loading = ref(true)
const error = ref('')
const keyword = ref('')
const vendorId = ref('')
const group = ref('')
const tagFilter = ref('')
const capabilityFilter = ref('')
const endpointFilter = ref('')
const quotaTypeFilter = ref<QuotaTypeFilter>('all')
const tokenUnit = ref<TokenUnit>('M')
const sort = ref<SortMode>('default')
const view = ref<ViewMode>('card')
const detailOpen = ref(false)
const detailModel = ref<PricingModel | null>(null)

const models = computed(() => payload.value?.data ?? [])
const vendors = computed(() => payload.value?.vendors ?? [])
const vendorMap = computed(() => new Map(vendors.value.map((item) => [item.id, item.name])))

const groupOptions = computed(() => {
  const names = new Set<string>()
  models.value.forEach((model) => {
    ;(model.enable_groups ?? []).forEach((item) => item && names.add(item))
  })
  return [
    { label: '全部分组', value: '' },
    ...[...names].sort().map((item) => ({ label: item, value: item })),
  ]
})

const vendorOptions = computed(() => [
  { label: '全部厂商', value: '' },
  ...vendors.value.map((item) => ({ label: item.name, value: String(item.id) })),
])

const sortOptions: { label: string; value: SortMode }[] = [
  { label: '默认排序', value: 'default' },
  { label: '名称 A-Z', value: 'name' },
  { label: '价格从低到高', value: 'priceAsc' },
  { label: '价格从高到低', value: 'priceDesc' },
]

const tagOptions = computed(() => {
  const set = new Set<string>()
  models.value.forEach((model) => (model.tags ?? []).forEach((tag) => set.add(tag)))
  return [...set].sort()
})
const capabilityOptions = computed(() => {
  const set = new Set<string>()
  models.value.forEach((model) => (model.capabilities ?? []).forEach((item) => set.add(item)))
  return [...set].sort()
})
const endpointOptions = computed(() => Object.keys(payload.value?.supported_endpoint ?? {}).sort())
const currencyConfig = computed(() => getCurrencyConfig())
const currencySymbol = computed(() => currentCurrencySymbol())

/** 按充值价显示时 (price * priceRate) / usdExchangeRate，再经 billing 格式化乘回汇率。 */
const priceRate = computed(() => {
  const value = (system.status as unknown as Record<string, unknown> | null)?.price
  const numeric = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 1
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 1
})
const showRechargePrice = ref(false)

function money(value: number, digits = 3): string {
  const config = currencyConfig.value
  let amount = value
  if (showRechargePrice.value) {
    const usdRate = config.quotaDisplayType === 'USD' ? 1 : config.usdExchangeRate
    amount = (amount * priceRate.value) / (usdRate > 0 ? usdRate : 1)
  }
  return formatBillingCurrencyFromUSD(amount, {
    digitsLarge: digits,
    digitsSmall: digits === 3 ? 6 : digits,
    abbreviate: false,
  })
}

/** 按量单价除以 token 单位（M=1, K=1000）。 */
function tokenDivisor(): number {
  return tokenUnit.value === 'K' ? 1000 : 1
}
function tokenUnitLabel(): string {
  return tokenUnit.value === 'K' ? '/1K' : '/1M'
}

function groupRatio(name: string): number {
  const value = payload.value?.group_ratio?.[name]
  return typeof value === 'number' && Number.isFinite(value) ? value : 1
}

/** 选中组用其倍率，否则取所有启用组的最小倍率（展示最优价）。 */
function displayGroupRatio(model: PricingModel): number {
  if (group.value) return groupRatio(group.value)
  const enabled = model.enable_groups ?? []
  if (!enabled.length) return 1
  const ratios = enabled
    .map((name) => groupRatio(name))
    .filter((value) => Number.isFinite(value) && value > 0)
  return ratios.length ? Math.min(...ratios) : 1
}

function isDynamic(model: PricingModel): boolean {
  return model.billing_mode === 'tiered_expr' && !!model.billing_expr
}

function unitPrice(model: PricingModel): number {
  const ratio = displayGroupRatio(model)
  if (model.quota_type === 1) return Number(model.model_price ?? 0) * ratio
  return Number(model.model_ratio ?? 0) * 2 * ratio
}

function priceLabel(model: PricingModel): string {
  if (isDynamic(model)) return '动态计费'
  if (model.quota_type === 1) return `${money(unitPrice(model), 4)} / 次`
  return `${money(unitPrice(model) / tokenDivisor())} ${tokenUnitLabel()}`
}

function outputLabel(model: PricingModel): string {
  if (isDynamic(model)) return `${dynamicEntries(model).map((item) => `${item.label} ${money(item.price / tokenDivisor())}`).join(' · ') || '按表达式计价'}`
  if (model.quota_type === 1) return '按次计费'
  const ratio = displayGroupRatio(model)
  return `${money(Number(model.model_ratio ?? 0) * 2 * Number(model.completion_ratio ?? 1) * ratio / tokenDivisor())} ${tokenUnitLabel()}`
}

function dynamicEntries(model: PricingModel): { label: string; price: number }[] {
  if (!model.billing_expr) return []
  const ratio = displayGroupRatio(model)
  const labels: Record<string, string> = {
    p: '输入',
    c: '输出',
    cr: '缓存',
    ai: '音频输入',
    ao: '音频输出',
  }
  const out: { label: string; price: number }[] = []
  const regex = /([a-z]+)\s*\*\s*([0-9]+(?:\.[0-9]+)?)/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(model.billing_expr)) !== null) {
    const label = labels[match[1] ?? '']
    const value = Number(match[2]) * ratio
    if (label && Number.isFinite(value) && !out.some((item) => item.label === label)) {
      out.push({ label, price: value })
    }
  }
  return out.slice(0, 4)
}

function vendorName(model: PricingModel): string {
  return model.vendor_name || vendorMap.value.get(Number(model.vendor_id)) || '通用'
}

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  const list = models.value.filter((model) => {
    const matchKeyword =
      !kw ||
      model.model_name.toLowerCase().includes(kw) ||
      vendorName(model).toLowerCase().includes(kw)
    const matchVendor = !vendorId.value || String(model.vendor_id ?? '') === vendorId.value
    const matchGroup = !group.value || (model.enable_groups ?? []).includes(group.value)
    const matchTag = !tagFilter.value || (model.tags ?? []).includes(tagFilter.value)
    const matchCapability = !capabilityFilter.value || (model.capabilities ?? []).includes(capabilityFilter.value)
    const matchEndpoint = !endpointFilter.value || (model.supported_endpoint_types ?? []).includes(endpointFilter.value)
    const matchQuotaType =
      quotaTypeFilter.value === 'all' ||
      (quotaTypeFilter.value === 'request' ? model.quota_type === 1 : model.quota_type !== 1)
    return matchKeyword && matchVendor && matchGroup && matchTag && matchCapability && matchEndpoint && matchQuotaType
  })
  if (sort.value === 'name') return [...list].sort((a, b) => a.model_name.localeCompare(b.model_name))
  if (sort.value === 'priceAsc') return [...list].sort((a, b) => unitPrice(a) - unitPrice(b))
  if (sort.value === 'priceDesc') return [...list].sort((a, b) => unitPrice(b) - unitPrice(a))
  return list
})

function openDetail(model: PricingModel) {
  detailModel.value = model
  detailOpen.value = true
}

function resetFilters() {
  keyword.value = ''
  vendorId.value = ''
  group.value = ''
  tagFilter.value = ''
  capabilityFilter.value = ''
  endpointFilter.value = ''
  quotaTypeFilter.value = 'all'
  sort.value = 'default'
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get<PricingPayload>('/api/pricing', undefined, {
      skipAuthHandler: true,
    })
    payload.value = res
    if (res.success === false) error.value = res.message || '模型目录未开放'
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载模型广场失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void system.load()
  void load()
})
</script>

<template>
  <PublicLayout>
    <section class="relative overflow-hidden px-4 pt-16 pb-8 sm:px-6">
      <div
        class="pointer-events-none absolute inset-0 -z-10 opacity-20 dark:opacity-10"
        style="background: radial-gradient(ellipse 50% 45% at 10% 15%, oklch(0.72 0.18 250 / 80%) 0%, transparent 70%), radial-gradient(ellipse 40% 35% at 85% 10%, oklch(0.65 0.15 200 / 60%) 0%, transparent 70%)"
      />
      <div class="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6">
        <div class="max-w-2xl">
          <p class="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] text-muted-foreground">
            <Sparkles class="size-3.5 text-primary" /> 模型广场
          </p>
          <h1 class="mt-5 text-3xl font-semibold tracking-tight md:text-4xl">一个目录，发现所有可用模型</h1>
          <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
            实时同步网关中的模型、厂商、分组与计费方式。价格以 {{ currencySymbol || 'USD' }} 计，实际扣费以使用日志为准。
          </p>
          <div class="mt-6 flex flex-wrap gap-3">
            <router-link
              :to="auth.isSignedIn ? '/playground' : '/sign-in'"
              class="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              去体验模型 <ArrowRight class="size-4" />
            </router-link>
            <router-link
              to="/docs"
              class="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-4 text-sm transition-colors hover:bg-muted"
            >
              <BookOpen class="size-3.5" /> 接入文档
            </router-link>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="card-surface min-w-24 px-4 py-3">
            <p class="text-xl font-semibold tabular-nums">{{ models.length }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground">模型</p>
          </div>
          <div class="card-surface min-w-24 px-4 py-3">
            <p class="text-xl font-semibold tabular-nums">{{ vendors.length }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground">厂商</p>
          </div>
          <div class="card-surface min-w-24 px-4 py-3">
            <p class="text-xl font-semibold tabular-nums">{{ groupOptions.length - 1 }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground">分组</p>
          </div>
          <div class="card-surface min-w-24 px-4 py-3">
            <p class="text-xl font-semibold tabular-nums">{{ Object.keys(payload?.supported_endpoint ?? {}).length }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground">协议</p>
          </div>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <div class="card-surface flex flex-wrap items-center gap-2 p-3">
        <div class="relative min-w-52 flex-1">
          <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="keyword" placeholder="搜索模型或厂商" class="pl-8" />
        </div>
        <div class="w-36">
          <AppSelect v-model="vendorId" :options="vendorOptions" placeholder="全部厂商" />
        </div>
        <div class="w-36">
          <AppSelect v-model="group" :options="groupOptions" placeholder="全部分组" />
        </div>
        <div class="w-32">
          <AppSelect v-model="tagFilter" :options="[{ label: '全部标签', value: '' }, ...tagOptions.map((item) => ({ label: item, value: item }))]" placeholder="全部标签" />
        </div>
        <div class="w-32">
          <AppSelect v-model="capabilityFilter" :options="[{ label: '全部能力', value: '' }, ...capabilityOptions.map((item) => ({ label: item, value: item }))]" placeholder="全部能力" />
        </div>
        <div class="w-32">
          <AppSelect v-model="endpointFilter" :options="[{ label: '全部协议', value: '' }, ...endpointOptions.map((item) => ({ label: item, value: item }))]" placeholder="全部协议" />
        </div>
        <div class="w-32">
          <AppSelect
            v-model="quotaTypeFilter"
            :options="[
              { label: '全部计费', value: 'all' },
              { label: '按量计费', value: 'quantity' },
              { label: '按次计费', value: 'request' },
            ]"
            placeholder="全部计费"
          />
        </div>
        <div class="w-40">
          <AppSelect v-model="sort" :options="sortOptions" placeholder="默认排序" />
        </div>
        <div class="flex items-center gap-0.5 rounded-lg border border-border p-0.5 text-[11px]">
          <button
            v-for="unit in (['M', 'K'] as TokenUnit[])"
            :key="unit"
            class="rounded-md px-2 py-1 transition-colors"
            :class="tokenUnit === unit ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'"
            @click="tokenUnit = unit"
          >
            /1{{ unit }}
          </button>
        </div>
        <button class="text-xs text-muted-foreground hover:text-foreground" @click="resetFilters">重置</button>
        <div class="flex items-center gap-1 rounded-lg border border-border p-0.5 text-[11px]">
          <button
            class="rounded-md px-2 py-1 transition-colors"
            :class="!showRechargePrice ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'"
            :title="`标准价（${currencySymbol || 'USD'}）`"
            @click="showRechargePrice = false"
          >
            标准价
          </button>
          <button
            class="rounded-md px-2 py-1 transition-colors"
            :class="showRechargePrice ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'"
            title="按充值价显示"
            @click="showRechargePrice = true"
          >
            充值价
          </button>
        </div>
        <div class="ml-auto flex items-center gap-1 rounded-lg border border-border p-1">
          <button
            class="flex size-7 items-center justify-center rounded-md transition-colors"
            :class="view === 'card' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'"
            aria-label="卡片视图"
            @click="view = 'card'"
          >
            <LayoutGrid class="size-3.5" />
          </button>
          <button
            class="flex size-7 items-center justify-center rounded-md transition-colors"
            :class="view === 'table' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'"
            aria-label="表格视图"
            @click="view = 'table'"
          >
            <List class="size-3.5" />
          </button>
        </div>
      </div>

      <div class="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>共 {{ filtered.length }} 个模型</span>
        <span v-if="payload?.pricing_version" class="font-mono text-[11px]">
          目录版本 {{ String(payload.pricing_version).slice(0, 8) }}
        </span>
      </div>

      <div v-if="loading" class="card-surface mt-4 flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <AppSpinner /> 正在同步模型目录…
      </div>
      <div v-else-if="error" class="card-surface mt-4 px-6 py-16 text-center">
        <p class="text-sm font-medium">{{ error }}</p>
        <p v-if="!auth.isSignedIn" class="mt-2 text-xs text-muted-foreground">
          <router-link to="/sign-in" class="text-primary hover:underline">登录</router-link>
          后可查看完整模型目录
        </p>
        <button class="mt-4 text-xs text-primary hover:underline" @click="load">重新加载</button>
      </div>
      <template v-else>
        <div v-if="view === 'card'" class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="model in filtered"
            :key="model.model_name"
            class="card-surface flex cursor-pointer flex-col p-5 transition-shadow hover:shadow-md"
            @click="openDetail(model)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold">{{ model.model_name }}</p>
                <p class="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Boxes class="size-3" /> {{ vendorName(model) }}
                </p>
              </div>
              <AppBadge v-if="isDynamic(model)" variant="info">动态计费</AppBadge>
              <AppBadge v-else-if="model.quota_type === 1" variant="warning">按次</AppBadge>
              <AppBadge v-else variant="success">按量</AppBadge>
            </div>

            <div class="mt-5 rounded-xl bg-muted/40 px-3 py-3">
              <div class="flex items-center justify-between text-xs">
                <span class="text-muted-foreground">{{ isDynamic(model) ? '参考价格' : '输入价格' }}</span>
                <span class="font-mono font-medium">{{ priceLabel(model) }}</span>
              </div>
              <div class="mt-2 flex items-center justify-between text-xs">
                <span class="text-muted-foreground">输出 / 明细</span>
                <span class="max-w-[70%] truncate text-right font-mono text-[11px]">{{ outputLabel(model) }}</span>
              </div>
            </div>

            <p v-if="isDynamic(model) && model.billing_expr" class="mt-3 line-clamp-2 font-mono text-[10px] leading-relaxed text-muted-foreground" :title="model.billing_expr">
              {{ model.billing_expr }}
            </p>

            <div class="mt-4 flex flex-wrap gap-1">
              <AppBadge v-for="item in (model.enable_groups ?? ['default']).slice(0, 4)" :key="item" variant="outline">
                {{ item }}
              </AppBadge>
              <AppBadge v-for="tag in (model.tags ?? []).slice(0, 3)" :key="tag" variant="secondary">{{ tag }}</AppBadge>
              <AppBadge v-for="cap in (model.capabilities ?? []).filter((c) => ['tools', 'function_calling', 'web_search', 'vision'].includes(c)).slice(0, 3)" :key="cap" variant="info">
                {{ cap === 'tools' ? '工具' : cap === 'function_calling' ? '函数调用' : cap === 'web_search' ? '联网' : '视觉' }}
              </AppBadge>
            </div>
            <div class="mt-auto flex items-center gap-1.5 pt-4 text-[11px] text-muted-foreground">
              <CircleDollarSign class="size-3" />
              {{ (model.supported_endpoint_types ?? []).join(' / ') || '标准协议' }}
            </div>
          </div>
        </div>

        <div v-else class="card-surface mt-4 overflow-hidden p-0">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr class="border-b border-border bg-[var(--table-header)] text-xs text-muted-foreground">
                  <th class="px-5 py-3 text-left font-medium">模型</th>
                  <th class="px-5 py-3 text-left font-medium">厂商</th>
                  <th class="px-5 py-3 text-left font-medium">计费</th>
                  <th class="px-5 py-3 text-left font-medium">输入</th>
                  <th class="px-5 py-3 text-left font-medium">输出 / 明细</th>
                  <th class="px-5 py-3 text-left font-medium">分组</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="model in filtered"
                  :key="model.model_name"
                  class="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-accent/40"
                  @click="openDetail(model)"
                >
                  <td class="px-5 py-3 font-medium">{{ model.model_name }}</td>
                  <td class="px-5 py-3 text-xs text-muted-foreground">{{ vendorName(model) }}</td>
                  <td class="px-5 py-3">
                    <AppBadge :variant="isDynamic(model) ? 'info' : model.quota_type === 1 ? 'warning' : 'success'">
                      {{ isDynamic(model) ? '动态' : model.quota_type === 1 ? '按次' : '按量' }}
                    </AppBadge>
                  </td>
                  <td class="px-5 py-3 font-mono text-xs">{{ priceLabel(model) }}</td>
                  <td class="max-w-64 truncate px-5 py-3 font-mono text-xs text-muted-foreground" :title="outputLabel(model)">
                    {{ outputLabel(model) }}
                  </td>
                  <td class="px-5 py-3">
                    <div class="flex flex-wrap gap-1">
                      <AppBadge v-for="item in (model.enable_groups ?? ['default']).slice(0, 3)" :key="item" variant="outline">
                        {{ item }}
                      </AppBadge>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <EmptyState
          v-if="!filtered.length"
          title="没有匹配的模型"
          description="尝试更换关键词、厂商或分组筛选。"
        />
      </template>

      <p class="mt-4 flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <Tag class="size-3.5 shrink-0" />
        说明：按量模型倍率 1.0 对应标准价 {{ formatBillingCurrencyFromUSD(2) }} / 1M tokens（按当前展示货币换算）；动态计费模型以表达式为准。选择分组后价格按分组倍率换算。
      </p>

      <AppDialog v-model="detailOpen" :title="detailModel?.model_name ?? '模型详情'" size="lg">
        <template v-if="detailModel">
          <p v-if="detailModel.description" class="text-sm text-muted-foreground">{{ detailModel.description }}</p>
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <div class="rounded-lg border border-border p-3">
              <p class="text-xs text-muted-foreground">厂商</p>
              <p class="mt-1 text-sm font-medium">{{ vendorName(detailModel) }}</p>
            </div>
            <div class="rounded-lg border border-border p-3">
              <p class="text-xs text-muted-foreground">计费方式</p>
              <p class="mt-1 text-sm font-medium">{{ isDynamic(detailModel) ? '动态计费' : detailModel.quota_type === 1 ? '按次计费' : '按 token 计费' }}</p>
            </div>
            <div class="rounded-lg border border-border p-3">
              <p class="text-xs text-muted-foreground">输入价格</p>
              <p class="mt-1 font-mono text-sm">{{ priceLabel(detailModel) }}</p>
            </div>
            <div class="rounded-lg border border-border p-3">
              <p class="text-xs text-muted-foreground">输出 / 明细</p>
              <p class="mt-1 font-mono text-xs break-all">{{ outputLabel(detailModel) }}</p>
            </div>
          </div>
          <div class="mt-4 space-y-3">
            <div>
              <p class="text-xs font-medium">标签与能力</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <AppBadge v-for="tag in detailModel.tags ?? []" :key="tag" variant="outline">{{ tag }}</AppBadge>
                <AppBadge v-for="cap in detailModel.capabilities ?? []" :key="cap" variant="secondary">{{ cap }}</AppBadge>
              </div>
            </div>
            <div>
              <p class="text-xs font-medium">支持协议</p>
              <p class="mt-1 text-xs text-muted-foreground">{{ (detailModel.supported_endpoint_types ?? []).join(' / ') || '标准协议' }}</p>
            </div>
            <div v-if="detailModel.billing_expr">
              <p class="text-xs font-medium">计费表达式</p>
              <pre class="mt-1 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]">{{ detailModel.billing_expr }}</pre>
            </div>
            <div v-if="detailModel.billing_plugin_variants?.length">
              <p class="text-xs font-medium">插件计费变体</p>
              <p class="mt-1 text-xs text-muted-foreground">{{ detailModel.billing_plugin_variants.length }} 个变体</p>
            </div>
          </div>
        </template>
      </AppDialog>
    </section>
  </PublicLayout>
</template>
