<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Code2, Copy, Eye, Plus, RotateCcw, Save, Trash2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatJsonText, validateJsonObject } from '@/lib/model-pricing'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{ editable?: boolean }>()
const emit = defineEmits<{
  (event: 'dirty-change', value: boolean): void
  (event: 'saved'): void
}>()

const OPTION_KEY = 'tool_price_setting.prices'
const DEFAULT_PRICES: Record<string, number> = {
  web_search: 10.0,
  web_search_preview: 10.0,
  'web_search_preview:gpt-4o*': 25.0,
  'web_search_preview:gpt-4.1*': 25.0,
  'web_search_preview:gpt-4o-mini*': 25.0,
  'web_search_preview:gpt-4.1-mini*': 25.0,
  file_search: 2.5,
  google_search: 14.0,
  'google_search:gemini-2.5*': 0.0,
  'google_search:gemini-2.0*': 0.0,
  'google_search:gemini-1.5*': 0.0,
  'google_search_grounded_prompt:gemini-2.5*': 35.0,
  'google_search_grounded_prompt:gemini-2.0*': 35.0,
  'google_search_grounded_prompt:gemini-1.5*': 35.0,
  image_generation: 150.0,
  search_std: 10.0,
  search_pro: 30.0,
  search_pro_sogou: 50.0,
  search_pro_quark: 50.0,
  search_strategy_turbo: 3.0,
  search_strategy_max: 4.0,
  search_strategy_agent: 4.0,
  search_strategy_agent_max: 4.0,
  bing_web_search: 14.0,
  'web_search:grok*': 5.0,
  x_search_posts: 5.0,
  x_search_profiles: 10.0,
  deepseek_search: 0.75,
  deepseek_fetch: 0.75,
}

interface ToolPriceRow {
  id: number
  key: string
  price: string
}

const editMode = ref<'visual' | 'json'>('visual')
const rows = ref<ToolPriceRow[]>([])
const jsonText = ref('')
const jsonError = ref('')
const nextRowId = ref(1)
const loading = ref(false)
const saving = ref(false)
const savedPrices = ref<Record<string, number>>({})

function parseToolPrice(value: string): number | null {
  if (value.trim() === '') return null
  const price = Number(value)
  if (!Number.isFinite(price) || price < 0) return null
  return price
}

function rowsToObject(list: ToolPriceRow[]): Record<string, number> {
  const prices: Record<string, number> = {}
  for (const row of list) {
    const key = row.key.trim()
    if (!key) continue
    const price = parseToolPrice(row.price)
    if (price === null) continue
    prices[key] = price
  }
  return prices
}

function objectToRows(prices: Record<string, number>): ToolPriceRow[] {
  return Object.entries(prices).map(([key, price], index) => ({
    id: index + 1,
    key,
    price: String(price),
  }))
}

function parseInitialPrices(raw: string | undefined): Record<string, number> {
  if (!raw) return { ...DEFAULT_PRICES }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const valid: Record<string, number> = {}
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) valid[key] = value
      }
      if (Object.keys(valid).length) return { ...DEFAULT_PRICES, ...valid }
    }
  } catch {
    // 配置损坏时回退到默认值
  }
  return { ...DEFAULT_PRICES }
}

const currentPrices = computed(() => rowsToObject(rows.value))
const invalidRowIds = computed(
  () => new Set(rows.value.filter((row) => parseToolPrice(row.price) === null).map((row) => row.id))
)
const dirty = computed(
  () => JSON.stringify(currentPrices.value) !== JSON.stringify(savedPrices.value)
)

function applyPrices(prices: Record<string, number>) {
  const initialRows = objectToRows(prices)
  rows.value = initialRows
  jsonText.value = JSON.stringify(prices, null, 2)
  jsonError.value = ''
  nextRowId.value = initialRows.length + 1
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: { key: string; value: string }[] }>(
      '/api/option/'
    )
    const items = Array.isArray(res.data) ? res.data : []
    const raw = items.find((item) => item.key === OPTION_KEY)?.value
    const prices = parseInitialPrices(raw)
    savedPrices.value = prices
    applyPrices(prices)
  } catch (error) {
    toastFromError(error, '加载工具价格失败')
    const prices = { ...DEFAULT_PRICES }
    savedPrices.value = prices
    applyPrices(prices)
  } finally {
    loading.value = false
  }
}

function syncFromRows(next: ToolPriceRow[]) {
  rows.value = next
  jsonText.value = JSON.stringify(rowsToObject(next), null, 2)
  jsonError.value = ''
}

function updateRow(id: number, field: 'key' | 'price', value: string) {
  syncFromRows(rows.value.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
}

function addRow() {
  const row: ToolPriceRow = { id: nextRowId.value, key: '', price: '0' }
  nextRowId.value += 1
  syncFromRows([...rows.value, row])
}

function removeRow(id: number) {
  syncFromRows(rows.value.filter((row) => row.id !== id))
}

function resetToDefault() {
  applyPrices({ ...DEFAULT_PRICES })
}

function onJsonInput(text: string) {
  jsonText.value = text
  const result = validateJsonObject(text, { numericValues: true })
  if (!result.valid || !result.value) {
    jsonError.value = result.error ?? 'JSON 校验失败'
    return
  }
  const prices: Record<string, number> = {}
  for (const [key, value] of Object.entries(result.value)) {
    prices[key] = Number(value)
  }
  const nextRows = objectToRows(prices)
  rows.value = nextRows
  nextRowId.value = nextRows.length + 1
  jsonError.value = ''
}

function formatJson() {
  const result = formatJsonText(jsonText.value)
  jsonText.value = result.text
  if (result.error) jsonError.value = result.error
  else onJsonInput(result.text)
}

async function copyJson() {
  try {
    await navigator.clipboard.writeText(jsonText.value)
    toast.success('已复制到剪贴板')
  } catch {
    toast.error('复制失败')
  }
}

async function save() {
  if (!props.editable) return
  if (invalidRowIds.value.size) {
    toast.error('存在无效价格，请输入有限的非负数字')
    return
  }
  if (editMode.value === 'json' && jsonError.value) {
    toast.error('请先修正 JSON 错误：' + jsonError.value)
    return
  }
  const prices = currentPrices.value
  if (Object.keys(prices).some((key) => !key.trim())) {
    toast.error('工具标识不能为空')
    return
  }
  saving.value = true
  try {
    await api.put('/api/option/', { key: OPTION_KEY, value: JSON.stringify(prices) })
    savedPrices.value = { ...prices }
    toast.success('工具价格已保存')
    emit('saved')
  } catch (error) {
    toastFromError(error, '保存工具价格失败')
  } finally {
    saving.value = false
  }
}

function toggleEditMode() {
  if (editMode.value === 'visual') {
    jsonText.value = JSON.stringify(currentPrices.value, null, 2)
    jsonError.value = ''
    editMode.value = 'json'
  } else {
    if (jsonError.value) {
      toast.error('请先修正 JSON 错误再切换模式')
      return
    }
    editMode.value = 'visual'
  }
}

watch(dirty, (value) => emit('dirty-change', value))
onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <div class="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
      <p>按工具调用次数计价（USD / 1K 次），当前展示换算约为 {{ formatBillingCurrencyFromUSD(10, { digitsLarge: 2, digitsSmall: 2 }) }} / 1K 次。按次计费模型不再额外收取工具费用。</p>
      <p class="mt-1">
        格式：<code class="rounded bg-background px-1 py-0.5 font-mono">web_search_preview</code> 为默认价格；
        <code class="rounded bg-background px-1 py-0.5 font-mono">web_search_preview:gpt-4o*</code> 为匹配模型前缀的覆盖价格。
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <template v-if="editMode === 'visual'">
        <AppButton size="sm" variant="outline" :disabled="!editable" @click="addRow">
          <Plus class="size-3.5" /> 添加
        </AppButton>
        <AppButton size="sm" variant="ghost" :disabled="!editable" @click="resetToDefault">
          <RotateCcw class="size-3.5" /> 恢复默认
        </AppButton>
      </template>
      <template v-else>
        <AppButton size="sm" variant="ghost" @click="copyJson"><Copy class="size-3.5" /> 复制 JSON</AppButton>
        <AppButton size="sm" variant="ghost" @click="formatJson">格式化</AppButton>
        <AppButton size="sm" variant="ghost" :disabled="!editable" @click="resetToDefault">
          <RotateCcw class="size-3.5" /> 恢复默认
        </AppButton>
      </template>
      <AppButton size="sm" variant="outline" class="ml-auto" @click="toggleEditMode">
        <Code2 v-if="editMode === 'visual'" class="size-3.5" />
        <Eye v-else class="size-3.5" />
        {{ editMode === 'visual' ? '切换 JSON' : '切换可视化' }}
      </AppButton>
    </div>

    <div v-if="!editable" class="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      当前账号无权修改工具价格，仅可查看。
    </div>

    <div v-if="loading" class="py-10 text-center text-xs text-muted-foreground">正在加载工具价格…</div>

    <template v-else-if="editMode === 'visual'">
      <div class="overflow-x-auto rounded-lg border border-border">
        <table class="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr class="border-b border-border bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="px-3 py-2.5 text-left font-medium">工具标识</th>
              <th class="w-48 px-3 py-2.5 text-left font-medium">价格（USD / 1K 次）</th>
              <th class="w-16 px-3 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id" class="border-b border-border/70 last:border-b-0">
              <td class="px-3 py-2">
                <AppInput
                  v-model="row.key"
                  size="sm"
                  placeholder="web_search_preview:gpt-4o*"
                  :disabled="!editable"
                />
              </td>
              <td class="px-3 py-2">
                <AppInput
                  v-model="row.price"
                  size="sm"
                  type="number"
                  :invalid="invalidRowIds.has(row.id)"
                  :disabled="!editable"
                />
                <p v-if="invalidRowIds.has(row.id)" class="mt-1 text-[11px] text-destructive">请输入有限的非负数字</p>
              </td>
              <td class="px-3 py-2 text-right">
                <AppButton size="icon" variant="ghost" :disabled="!editable" @click="removeRow(row.id)">
                  <Trash2 class="size-4 text-destructive" />
                </AppButton>
              </td>
            </tr>
            <tr v-if="!rows.length">
              <td colspan="3" class="px-3 py-10 text-center text-xs text-muted-foreground">没有配置工具价格</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <template v-else>
      <div class="space-y-2">
        <AppTextarea
          v-model="jsonText"
          :rows="14"
          class="font-mono text-xs"
          :class="jsonError ? 'border-destructive' : ''"
          placeholder='{"web_search": 10}'
        />
        <p v-if="jsonError" class="text-xs text-destructive">{{ jsonError }}</p>
        <p v-else class="text-[11px] text-muted-foreground">JSON 对象：工具标识 → 有限的非负数字。</p>
      </div>
    </template>

    <div class="flex items-center justify-end gap-2 border-t border-border pt-3">
      <span v-if="dirty" class="mr-auto text-[11px] text-warning">有未保存的更改</span>
      <AppButton size="sm" :loading="saving" :disabled="!dirty || !editable" @click="save">
        <Save class="size-3.5" /> 保存工具价格
      </AppButton>
    </div>
  </div>
</template>
