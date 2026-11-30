<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Code,
  Download,
  ListPlus,
  Plus,
  Table,
  Trash2,
  Upload,
} from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { copyText } from '@/lib/utils'
import { toast, toastFromError } from '@/lib/toast'

/** 可视化 + JSON 双模式的模型映射编辑器。 */
const props = defineProps<{
  modelValue: string
  modelOptions?: string[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
}>()

interface MappingRow {
  id: number
  from: string
  to: string
}

const DUPLICATE_SENTINEL = '{"__duplicate_mapping__": '
const FILTER_THRESHOLD = 6

const mode = ref<'visual' | 'json'>('visual')
const rows = ref<MappingRow[]>([])
const jsonValue = ref(props.modelValue)
const jsonError = ref('')
const filter = ref('')
const batchOpen = ref(false)
const importText = ref('')

let seq = 0
let lastEmitted = props.modelValue

const duplicateSources = computed(() => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  rows.value.forEach((row) => {
    const from = row.from.trim()
    if (!from) return
    if (seen.has(from)) duplicates.add(from)
    else seen.add(from)
  })
  return [...duplicates]
})

const visibleRows = computed(() => {
  const keyword = filter.value.trim().toLowerCase()
  if (rows.value.length < FILTER_THRESHOLD || !keyword) return rows.value
  return rows.value.filter(
    (row) =>
      row.from.toLowerCase().includes(keyword) ||
      row.to.toLowerCase().includes(keyword)
  )
})

const exportText = computed(() => {
  const obj: Record<string, string> = {}
  rows.value.forEach((row) => {
    if (row.from.trim()) obj[row.from.trim()] = row.to.trim()
  })
  return Object.keys(obj).length ? JSON.stringify(obj, null, 2) : ''
})

function createRow(from = '', to = ''): MappingRow {
  seq += 1
  return { id: seq, from, to }
}

function parseRows(value: string): boolean {
  if (!value.trim()) {
    rows.value = []
    jsonError.value = ''
    return true
  }
  try {
    const parsed = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      jsonError.value = '模型映射必须是 JSON 对象'
      return false
    }
    if (Object.values(parsed).some((item) => typeof item !== 'string')) {
      jsonError.value = '模型映射的值必须是字符串'
      return false
    }
    rows.value = Object.entries(parsed).map(([from, to]) =>
      createRow(from, String(to))
    )
    jsonError.value = ''
    return true
  } catch {
    jsonError.value = '模型映射不是合法的 JSON'
    return false
  }
}

function emitValue(value: string) {
  lastEmitted = value
  jsonValue.value = value
  emit('update:modelValue', value)
}

watch(
  () => props.modelValue,
  (value) => {
    // 自己发出的值不再回灌，避免输入时光标跳动。
    if (value === lastEmitted) return
    lastEmitted = value
    jsonValue.value = value
    parseRows(value)
  },
  { immediate: true }
)

function syncRows(next: MappingRow[]) {
  rows.value = next
  if (duplicateSources.value.length) {
    jsonError.value = `重复的源模型：${duplicateSources.value.join(', ')}`
    // 写入非法 JSON 作为哨兵，保存阶段的校验会阻止提交。
    emitValue(DUPLICATE_SENTINEL)
    return
  }
  jsonError.value = ''
  emitValue(exportText.value)
}

function addRow() {
  syncRows([...rows.value, createRow()])
}

function removeRow(id: number) {
  syncRows(rows.value.filter((row) => row.id !== id))
}

function changeRow(id: number, field: 'from' | 'to', value: string) {
  syncRows(
    rows.value.map((row) => (row.id === id ? { ...row, [field]: value } : row))
  )
}

function onJsonInput(value: string) {
  emitValue(value)
  parseRows(value)
}

function switchMode(next: 'visual' | 'json') {
  if (next === mode.value) return
  if (next === 'visual') {
    parseRows(jsonValue.value === DUPLICATE_SENTINEL ? '' : jsonValue.value)
  } else if (!duplicateSources.value.length) {
    emitValue(exportText.value)
  }
  mode.value = next
}

function fillTemplate() {
  const template = JSON.stringify(
    { 'gpt-3.5-turbo': 'gpt-3.5-turbo-0125' },
    null,
    2
  )
  emitValue(template)
  parseRows(template)
}

/** 支持 JSON 对象，或每行 `请求模型=上游模型` / `请求模型,上游模型`。 */
function parseImport(text: string): MappingRow[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid')
    }
    return Object.entries(parsed).map(([from, to]) =>
      createRow(from, typeof to === 'string' ? to : String(to ?? ''))
    )
  } catch {
    const result: MappingRow[] = []
    trimmed.split(/\r?\n/).forEach((line) => {
      const content = line.trim()
      if (!content || content.startsWith('#')) return
      const separator = content.includes('=')
        ? '='
        : content.includes(',')
          ? ','
          : content.includes('→')
            ? '→'
            : null
      if (!separator) return
      const [from, ...rest] = content.split(separator)
      const to = rest.join(separator)
      if (from?.trim() && to?.trim()) result.push(createRow(from.trim(), to.trim()))
    })
    return result
  }
}

function applyImport() {
  const imported = parseImport(importText.value)
  if (!imported.length) {
    toast.error('未识别到可导入的映射，请使用 JSON 对象或 每行 请求模型=上游模型')
    return
  }
  syncRows([...rows.value, ...imported])
  importText.value = ''
  batchOpen.value = false
  toast.success(`已导入 ${imported.length} 条映射`)
}

async function copyExport() {
  if (!exportText.value) {
    toast.error('暂无可导出的映射')
    return
  }
  try {
    if (await copyText(exportText.value)) toast.success('映射 JSON 已复制')
    else toast.error('复制失败')
  } catch (error) {
    toastFromError(error, '复制失败')
  }
}

function removeAll() {
  syncRows([])
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex rounded-lg border border-border p-0.5 text-xs">
        <button
          type="button"
          class="flex items-center gap-1 rounded-md px-2 py-1 transition-colors"
          :class="mode === 'visual' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'"
          :disabled="disabled"
          @click="switchMode('visual')"
        >
          <Table class="size-3.5" /> 可视化
        </button>
        <button
          type="button"
          class="flex items-center gap-1 rounded-md px-2 py-1 transition-colors"
          :class="mode === 'json' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'"
          :disabled="disabled"
          @click="switchMode('json')"
        >
          <Code class="size-3.5" /> JSON
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <AppButton size="sm" variant="ghost" :disabled="disabled" @click="batchOpen = true">
          <ListPlus class="size-3.5" /> 批量导入导出
        </AppButton>
        <AppButton size="sm" variant="link" :disabled="disabled" @click="fillTemplate">填入示例</AppButton>
      </div>
    </div>

    <p v-if="jsonError" class="rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
      {{ jsonError }}
    </p>
    <p v-if="duplicateSources.length" class="rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5 text-[11px] text-warning">
      重复的源模型：{{ duplicateSources.join(', ') }}（源模型只能映射一次）
    </p>

    <template v-if="mode === 'visual'">
      <p class="text-[11px] text-muted-foreground">
        左侧为用户调用的模型名，右侧为转发到上游的模型名。
      </p>
      <datalist id="mapping-model-suggestions">
        <option v-for="model in (modelOptions || [])" :key="model" :value="model" />
      </datalist>
      <div v-if="rows.length > 0" class="space-y-1.5">
        <div v-if="rows.length >= FILTER_THRESHOLD" class="space-y-1">
          <AppInput v-model="filter" size="sm" placeholder="按模型名筛选映射" />
          <p v-if="filter.trim()" class="text-[11px] text-muted-foreground">
            显示 {{ visibleRows.length }} / {{ rows.length }} 条
          </p>
        </div>
        <div class="grid grid-cols-[1fr_1fr_auto] gap-1.5 text-[11px] font-medium text-muted-foreground">
          <span>请求模型</span>
          <span>上游模型</span>
          <span class="w-8" />
        </div>
        <div
          v-for="row in visibleRows"
          :key="row.id"
          class="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5"
        >
          <AppInput
            :model-value="row.from"
            size="sm"
            list="mapping-model-suggestions"
            placeholder="gpt-4o"
            :disabled="disabled"
            @update:model-value="changeRow(row.id, 'from', String($event))"
          />
          <AppInput
            :model-value="row.to"
            size="sm"
            list="mapping-model-suggestions"
            placeholder="gpt-4o-2024-08-06"
            :disabled="disabled"
            @update:model-value="changeRow(row.id, 'to', String($event))"
          />
          <AppButton size="sm" variant="ghost" :disabled="disabled" title="删除映射" @click="removeRow(row.id)">
            <Trash2 class="size-3.5" />
          </AppButton>
        </div>
        <p v-if="!visibleRows.length" class="py-2 text-center text-[11px] text-muted-foreground">
          没有匹配的映射
        </p>
      </div>
      <div v-else class="flex h-16 items-center justify-center rounded-md border border-dashed border-border text-[11px] text-muted-foreground">
        暂无模型映射，点击下方按钮添加
      </div>
      <div class="flex items-center justify-between gap-2">
        <AppButton size="sm" variant="outline" class="w-full" :disabled="disabled" @click="addRow">
          <Plus class="size-3.5" /> 添加映射
        </AppButton>
        <AppButton v-if="rows.length" size="sm" variant="ghost" :disabled="disabled" @click="removeAll">清空</AppButton>
      </div>
    </template>

    <template v-else>
      <p class="text-[11px] text-muted-foreground">JSON 键为请求模型名，值为上游模型名。</p>
      <AppTextarea
        :model-value="jsonValue"
        :rows="6"
        placeholder='{"request-model": "upstream-model"}'
        :disabled="disabled"
        :invalid="!!jsonError"
        @update:model-value="onJsonInput(String($event))"
      />
    </template>

    <AppDialog v-model="batchOpen" title="批量导入 / 导出模型映射" size="lg">
      <div class="space-y-3">
        <div class="space-y-1.5">
          <label class="text-xs font-medium">导入（JSON 对象或每行 请求模型=上游模型）</label>
          <AppTextarea v-model="importText" :rows="7" placeholder='{"gpt-4o": "gpt-4o-2024-08-06"}' />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">导出当前映射</label>
          <AppTextarea :model-value="exportText" :rows="7" readonly placeholder="暂无映射" />
        </div>
      </div>
      <template #footer>
        <AppButton size="sm" variant="outline" @click="batchOpen = false">关闭</AppButton>
        <AppButton size="sm" variant="outline" @click="copyExport"><Download class="size-3.5" /> 复制导出</AppButton>
        <AppButton size="sm" :disabled="disabled" @click="applyImport"><Upload class="size-3.5" /> 导入合并</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
