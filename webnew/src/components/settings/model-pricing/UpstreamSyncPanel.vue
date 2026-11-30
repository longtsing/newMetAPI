<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CheckSquare, RefreshCw } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import {
  adjustSyncValues,
  formatPricingValue,
  type SyncAdjustMode,
  type SyncValues,
} from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'
import SyncConflictDialog, { type SyncConflictItem } from './SyncConflictDialog.vue'

const props = defineProps<{ editable?: boolean }>()
const emit = defineEmits<{ (event: 'saved'): void }>()

interface UpstreamChannel {
  id: number
  name: string
  base_url?: string
  status?: number
  type?: number
}
interface SyncPrices {
  current?: SyncValues
  upstreams?: Record<string, SyncValues>
}

const channels = ref<UpstreamChannel[]>([])
const selectedChannels = ref<Set<number>>(new Set())
const prices = ref<Record<string, SyncPrices>>({})
const selections = ref<Record<string, string>>({})
const loading = ref(false)
const fetching = ref(false)
const saving = ref(false)
const tested = ref('')
const keyword = ref('')
const adjustMode = ref<SyncAdjustMode>('keep')
const adjustRate = ref<number | string>(1)
const conflictOpen = ref(false)
const conflictItems = ref<SyncConflictItem[]>([])

const ratioLabels: Record<string, string> = {
  model_ratio: '模型倍率',
  completion_ratio: '补全倍率',
  cache_ratio: '缓存倍率',
  create_cache_ratio: '缓存写入倍率',
  image_ratio: '图片倍率',
  audio_ratio: '音频输入倍率',
  audio_completion_ratio: '音频输出倍率',
  model_price: '按次价格',
  billing_mode: '计费模式',
  billing_expr: '计费表达式',
}
const pricingKeys: Record<string, string> = {
  model_ratio: 'ModelRatio',
  completion_ratio: 'CompletionRatio',
  cache_ratio: 'CacheRatio',
  create_cache_ratio: 'CreateCacheRatio',
  image_ratio: 'ImageRatio',
  audio_ratio: 'AudioRatio',
  audio_completion_ratio: 'AudioCompletionRatio',
  model_price: 'ModelPrice',
  billing_mode: 'billing_setting.billing_mode',
  billing_expr: 'billing_setting.billing_expr',
}

const names = computed(() =>
  Object.keys(prices.value)
    .filter((name) => !keyword.value.trim() || name.toLowerCase().includes(keyword.value.trim().toLowerCase()))
    .sort()
)
const allNames = computed(() => Object.keys(prices.value).sort())
const selectedCount = computed(() => Object.keys(selections.value).length)
const allSelected = computed(
  () => allNames.value.length > 0 && allNames.value.every((name) => !!selections.value[name])
)

function defaultEndpoint(channel: UpstreamChannel) {
  if (channel.id === -100) return '/llm-metadata/api/newapi/ratio_config-v1-base.json'
  if (channel.id === -101) return 'https://models.dev/api.json'
  if (channel.type === 20) return 'openrouter'
  return '/api/pricing'
}

async function loadChannels() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: UpstreamChannel[] }>('/api/ratio_sync/channels')
    channels.value = Array.isArray(res.data) ? res.data : []
    selectedChannels.value = new Set(channels.value.slice(0, 1).map((channel) => channel.id))
  } catch (error) {
    toastFromError(error, '加载价格同步渠道失败')
  } finally {
    loading.value = false
  }
}

function toggleChannel(id: number) {
  const next = new Set(selectedChannels.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedChannels.value = next
}

async function fetchPrices() {
  if (!selectedChannels.value.size) {
    toast.error('请至少选择一个上游渠道')
    return
  }
  fetching.value = true
  prices.value = {}
  selections.value = {}
  tested.value = ''
  try {
    const upstreams = channels.value
      .filter((channel) => selectedChannels.value.has(channel.id))
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        base_url: channel.base_url ?? '',
        endpoint: defaultEndpoint(channel),
      }))
    const res = await api.post<{
      success?: boolean
      data?: {
        prices?: Record<string, SyncPrices>
        test_results?: { name: string; status: string; error?: string }[]
      }
    }>('/api/ratio_sync/fetch', { upstreams, timeout: 15, include_unchanged: false })
    prices.value = res.data?.prices ?? {}
    const errors = (res.data?.test_results ?? []).filter((item) => item.status === 'error')
    tested.value = errors.map((item) => `${item.name}: ${item.error ?? '失败'}`).join('\n')
    if (!allNames.value.length) toast.success('没有发现价格差异')
    if (errors.length) toast.warning(`${errors.length} 个渠道测试失败`)
  } catch (error) {
    toastFromError(error, '获取上游价格失败')
  } finally {
    fetching.value = false
  }
}

function sourceOptions(name: string) {
  return Object.keys(prices.value[name]?.upstreams ?? {})
}

function toggleAll() {
  if (!allNames.value.length) return
  if (allSelected.value) {
    selections.value = {}
    return
  }
  const next: Record<string, string> = {}
  allNames.value.forEach((name) => {
    const options = sourceOptions(name)
    if (options.length) next[name] = options[0]
  })
  selections.value = next
}

function describe(values?: SyncValues) {
  if (!values || !Object.keys(values).length) return '—'
  return Object.entries(values)
    .map(([key, value]) => `${ratioLabels[key] ?? key}: ${formatPricingValue(key, value)}`)
    .join(' · ')
}

function adjustedValues(name: string): { values?: SyncValues; error?: string } {
  const source = selections.value[name]
  const upstream = prices.value[name]?.upstreams?.[source] ?? {}
  if (typeof upstream.billing_expr === 'string' && adjustMode.value !== 'keep') {
    return {
      values: upstream,
      error: '表达式价格无法自动换算，请核对后再应用或改用手动编辑。',
    }
  }
  return adjustSyncValues(upstream, adjustMode.value, Number(adjustRate.value))
}

function adjustmentSummary(): string {
  if (adjustMode.value === 'keep') return '保持上游原值，不做汇率换算。'
  const rate = Number(adjustRate.value)
  const symbol = adjustMode.value === 'divide' ? '÷' : '×'
  return `已对所选来源的基础价格统一执行 ${symbol} ${rate} 换算；倍率字段保持上游原值。`
}

/** 先展示差异与换算结果，确认后才真正 PATCH。 */
function apply() {
  if (!props.editable) return
  if (!selectedCount.value) {
    toast.error('请为至少一个模型选择价格来源')
    return
  }
  conflictItems.value = Object.keys(selections.value).map((name) => {
    const source = selections.value[name]
    const upstream = prices.value[name]?.upstreams?.[source] ?? {}
    const adjusted = adjustedValues(name)
    return {
      model: name,
      source,
      current: describe(prices.value[name]?.current),
      upstream: describe(upstream),
      final: describe(adjusted.values ?? upstream),
      note: adjusted.error,
    }
  })
  conflictOpen.value = true
}

async function doApply() {
  if (!props.editable) return
  saving.value = true
  try {
    const pricingRes = await api.get<{
      success?: boolean
      data?: { entries?: { model_name: string; version: string }[]; empty_version?: string }
    }>('/api/option/model_pricing')
    const versions = new Map(
      (pricingRes.data?.entries ?? []).map((entry) => [entry.model_name, entry.version])
    )
    const changes = Object.keys(selections.value).map((modelName) => {
      const adjusted = adjustedValues(modelName)
      const upstream = adjusted.values ?? {}
      const pricing: Record<string, string | number> = {}
      Object.entries(upstream).forEach(([key, value]) => {
        const target = pricingKeys[key]
        if (target && value !== undefined && value !== null && value !== '') pricing[target] = value
      })
      return {
        model_name: modelName,
        expected_version: versions.get(modelName) ?? pricingRes.data?.empty_version ?? '',
        pricing,
      }
    })
    await api.patch('/api/option/model_pricing', { changes })
    toast.success(`已同步 ${changes.length} 个模型的价格`)
    conflictOpen.value = false
    emit('saved')
    prices.value = {}
    selections.value = {}
  } catch (error) {
    toastFromError(error, '应用价格同步失败')
  } finally {
    saving.value = false
  }
}

onMounted(loadChannels)
</script>

<template>
  <div class="space-y-4">
    <div class="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
      从上游渠道抓取价格，对比差异后为每个模型选择来源，最后应用到本地定价。应用时使用 <code class="font-mono">expected_version</code> 做并发校验。
    </div>

    <div>
      <p class="mb-2 text-xs font-medium">上游渠道</p>
      <div v-if="loading" class="text-xs text-muted-foreground">正在加载渠道…</div>
      <div v-else class="grid gap-2 sm:grid-cols-2">
        <label
          v-for="channel in channels"
          :key="channel.id"
          class="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs"
        >
          <input
            type="checkbox"
            class="size-3.5 accent-primary"
            :checked="selectedChannels.has(channel.id)"
            :disabled="!editable"
            @change="toggleChannel(channel.id)"
          />
          <span class="min-w-0 flex-1 truncate">{{ channel.name }}</span>
          <span class="truncate text-muted-foreground">{{ channel.base_url }}</span>
        </label>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <AppButton size="sm" :loading="fetching" :disabled="!editable" @click="fetchPrices">
        <RefreshCw class="size-3.5" /> 抓取差异
      </AppButton>
      <AppInput v-model="keyword" size="sm" placeholder="搜索模型名称" class="w-48" />
      <span class="text-xs text-muted-foreground">
        共 {{ allNames.length }} 个差异模型，已选 {{ selectedCount }} 个
      </span>
      <AppButton size="sm" variant="outline" :disabled="!allNames.length" @click="toggleAll">
        {{ allSelected ? '取消全选' : '全选模型' }}
      </AppButton>
    </div>

    <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
      <span class="text-muted-foreground">批量汇率换算</span>
      <select
        v-model="adjustMode"
        class="h-8 rounded-lg border border-input bg-background px-2 text-xs"
        :disabled="!editable"
      >
        <option value="keep">保持原值</option>
        <option value="multiply">× 乘以</option>
        <option value="divide">÷ 除以</option>
      </select>
      <AppInput
        v-model="adjustRate"
        size="sm"
        type="number"
        step="any"
        class="w-24"
        :disabled="!editable || adjustMode === 'keep'"
      />
      <span class="text-[11px] text-muted-foreground">{{ adjustmentSummary() }}</span>
    </div>

    <pre v-if="tested" class="max-h-24 overflow-auto rounded-lg border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">{{ tested }}</pre>

    <div class="overflow-x-auto rounded-lg border border-border">
      <table class="w-full min-w-[760px] border-collapse text-xs">
        <thead>
          <tr class="border-b border-border bg-[var(--table-header)] text-muted-foreground">
            <th class="px-3 py-2.5 text-left font-medium">模型</th>
            <th class="px-3 py-2.5 text-left font-medium">当前价格</th>
            <th class="w-40 px-3 py-2.5 text-left font-medium">来源</th>
            <th class="px-3 py-2.5 text-left font-medium">上游价格</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="name in names" :key="name" class="border-b border-border/70 last:border-b-0">
            <td class="px-3 py-2 font-medium">{{ name }}</td>
            <td class="px-3 py-2 text-[11px] text-muted-foreground">{{ describe(prices[name]?.current) }}</td>
            <td class="px-3 py-2">
              <select
                v-model="selections[name]"
                class="h-8 w-full rounded-lg border border-input bg-background px-2 text-xs outline-none"
                :disabled="!editable"
              >
                <option value="">不使用</option>
                <option v-for="source in sourceOptions(name)" :key="source" :value="source">{{ source }}</option>
              </select>
            </td>
            <td class="px-3 py-2 text-[11px] text-muted-foreground">
              {{ selections[name] ? describe(prices[name]?.upstreams?.[selections[name]]) : '—' }}
            </td>
          </tr>
          <tr v-if="!names.length">
            <td colspan="4" class="px-3 py-10 text-center text-muted-foreground">点击"抓取差异"开始比较价格。</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="flex items-center justify-end gap-2 border-t border-border pt-3">
      <span v-if="!editable" class="mr-auto text-xs text-muted-foreground">当前账号无权应用同步。</span>
      <AppButton size="sm" :disabled="!editable || !selectedCount" @click="apply">
        <CheckSquare class="size-3.5" /> 应用到定价
      </AppButton>
    </div>

    <SyncConflictDialog
      v-model="conflictOpen"
      :items="conflictItems"
      :summary="adjustmentSummary()"
      :loading="saving"
      @confirm="doApply"
    />
  </div>
</template>
