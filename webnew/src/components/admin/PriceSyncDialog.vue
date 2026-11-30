<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RefreshCw } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import {
  adjustSyncValues,
  formatPricingValue,
  type SyncAdjustMode,
  type SyncValues,
} from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'
import SyncConflictDialog, {
  type SyncConflictItem,
} from '@/components/settings/model-pricing/SyncConflictDialog.vue'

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

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const channels = ref<UpstreamChannel[]>([])
const selectedChannels = ref<Set<number>>(new Set())
const prices = ref<Record<string, SyncPrices>>({})
const selections = ref<Record<string, string>>({})
const loading = ref(false)
const fetching = ref(false)
const saving = ref(false)
const tested = ref('')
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

const names = computed(() => Object.keys(prices.value).sort())
const selectedCount = computed(() => Object.keys(selections.value).length)
const allSelected = computed(() => names.value.length > 0 && names.value.every((name) => !!selections.value[name]))

function close() {
  emits('update:modelValue', false)
}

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
    if (!names.value.length) toast.success('没有发现价格差异')
    if (errors.length) toast.warning(`${errors.length} 个渠道测试失败`)
  } catch (error) {
    toastFromError(error, '获取上游价格失败')
  } finally {
    fetching.value = false
  }
}

function toggleChannel(id: number) {
  const next = new Set(selectedChannels.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedChannels.value = next
}

function sourceOptions(name: string) {
  return Object.keys(prices.value[name]?.upstreams ?? {})
}

function toggleAll() {
  if (!names.value.length) return
  if (allSelected.value) {
    selections.value = {}
    return
  }
  const next: Record<string, string> = {}
  names.value.forEach((name) => {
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
  saving.value = true
  try {
    const selectedNames = Object.keys(selections.value)
    const pricingRes = await api.get<{
      success?: boolean
      data?: { entries?: { model_name: string; version: string }[]; empty_version?: string }
    }>('/api/option/model_pricing')
    const versions = new Map((pricingRes.data?.entries ?? []).map((entry) => [entry.model_name, entry.version]))
    const changes = selectedNames.map((modelName) => {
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
    emits('saved')
    close()
  } catch (error) {
    toastFromError(error, '应用价格同步失败')
  } finally {
    saving.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open && !channels.value.length) void loadChannels()
  }
)
</script>

<template>
  <AppDialog v-model="open" title="同步模型价格" size="lg" description="从上游渠道抓取价格，并为每个差异模型选择来源。">
    <div class="space-y-4">
      <div>
        <p class="mb-2 text-xs font-medium">上游渠道</p>
        <div v-if="loading" class="text-xs text-muted-foreground">正在加载渠道…</div>
        <div v-else class="grid gap-2 sm:grid-cols-2">
          <label v-for="channel in channels" :key="channel.id" class="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
            <input type="checkbox" :checked="selectedChannels.has(channel.id)" @change="toggleChannel(channel.id)" />
            <span class="min-w-0 flex-1 truncate">{{ channel.name }}</span>
            <span class="truncate text-muted-foreground">{{ channel.base_url }}</span>
          </label>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <AppButton size="sm" :loading="fetching" @click="fetchPrices"><RefreshCw class="size-3.5" /> 抓取差异</AppButton>
        <span class="text-xs text-muted-foreground">共 {{ names.length }} 个差异模型，已选 {{ selectedCount }} 个</span>
        <AppButton size="sm" variant="outline" :disabled="!names.length" @click="toggleAll">
          {{ allSelected ? '取消全选' : '全选模型' }}
        </AppButton>
      </div>

      <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
        <span class="text-muted-foreground">批量汇率换算</span>
        <select
          v-model="adjustMode"
          class="h-8 rounded-lg border border-input bg-background px-2 text-xs"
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
          :disabled="adjustMode === 'keep'"
        />
        <span class="text-[11px] text-muted-foreground">{{ adjustmentSummary() }}</span>
      </div>

      <pre v-if="tested" class="max-h-24 overflow-auto rounded-lg border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">{{ tested }}</pre>

      <div class="max-h-[46vh] overflow-y-auto rounded-lg border border-border">
        <table class="w-full min-w-[720px] border-collapse text-xs">
          <thead class="sticky top-0 bg-[var(--table-header)]">
            <tr class="text-muted-foreground">
              <th class="px-3 py-2 text-left font-medium">模型</th>
              <th class="px-3 py-2 text-left font-medium">差异字段</th>
              <th class="px-3 py-2 text-left font-medium">当前值</th>
              <th class="px-3 py-2 text-left font-medium">来源</th>
              <th class="px-3 py-2 text-left font-medium">上游值</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="name in names" :key="name" class="border-t border-border/70">
              <td class="px-3 py-2 font-medium">{{ name }}</td>
              <td class="px-3 py-2">
                <div class="flex flex-wrap gap-1">
                  <span v-for="key in Object.keys(prices[name]?.current ?? {})" :key="key" class="rounded bg-muted px-1.5 py-0.5">
                    {{ ratioLabels[key] ?? key }}
                  </span>
                </div>
              </td>
              <td class="px-3 py-2 font-mono text-[10px] text-muted-foreground">
                {{ JSON.stringify(prices[name]?.current ?? {}) }}
              </td>
              <td class="px-3 py-2">
                <select v-model="selections[name]" class="w-36 rounded border border-border bg-background px-2 py-1">
                  <option value="">不使用</option>
                  <option v-for="source in sourceOptions(name)" :key="source" :value="source">{{ source }}</option>
                </select>
              </td>
              <td class="px-3 py-2 font-mono text-[10px] text-muted-foreground">
                {{ selections[name] ? JSON.stringify(prices[name]?.upstreams?.[selections[name]] ?? {}) : '—' }}
              </td>
            </tr>
            <tr v-if="!names.length">
              <td colspan="5" class="px-3 py-10 text-center text-muted-foreground">点击“抓取差异”开始比较价格。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :disabled="!selectedCount" @click="apply">应用到定价</AppButton>
    </template>
  </AppDialog>

  <SyncConflictDialog
    v-model="conflictOpen"
    :items="conflictItems"
    :summary="adjustmentSummary()"
    :loading="saving"
    @confirm="doApply"
  />
</template>
