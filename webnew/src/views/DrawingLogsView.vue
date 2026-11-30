<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Check, Copy, Eye, Image as ImageIcon, RotateCcw, Search } from 'lucide-vue-next'

import LogDetailSection, { type LogDetailRow } from '@/components/logs/LogDetailSection.vue'
import LogPromptDialog from '@/components/logs/LogPromptDialog.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import LogSectionTabs from '@/components/layout/LogSectionTabs.vue'
import { api } from '@/lib/api'
import { formatDateTime, formatMs } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface MjLog {
  id: number
  user_id: number
  username?: string
  channel_id: number
  code: number
  mj_id: string
  action: string
  submit_time: number
  finish_time?: number
  start_time?: number
  fail_reason?: string
  progress: string
  prompt: string
  prompt_en?: string
  description?: string
  image_url?: string
  status: string
  created_at?: number
}

const auth = useAuthStore()
const rows = ref<MjLog[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const scope = ref(auth.isAdmin ? 'all' : 'self')

const filters = reactive({ mj_id: '', action: '', startTime: '', endTime: '' })
const copiedKey = ref('')

const scopeTabs = [
  { key: 'all', label: '全部' },
  { key: 'self', label: '仅自己' },
]

const actionOptions = [
  { label: '全部类型', value: '' },
  { label: '生成', value: 'IMAGINE' },
  { label: '放大', value: 'UPSCALE' },
  { label: '变化', value: 'VARIATION' },
  { label: '强变换', value: 'HIGH_VARIATION' },
  { label: '弱变换', value: 'LOW_VARIATION' },
  { label: '平移', value: 'PAN' },
  { label: '视频', value: 'VIDEO' },
  { label: '图生图', value: 'EDITS' },
  { label: '描述', value: 'DESCRIBE' },
  { label: '混合', value: 'BLEND' },
  { label: '局部重绘', value: 'INPAINT' },
  { label: '换脸', value: 'SWAP_FACE' },
  { label: '缩放', value: 'ZOOM' },
]

const actionLabel = (action?: string) =>
  actionOptions.find((item) => item.value === action)?.label ?? action ?? '—'

const submitResultLabel = (code?: number) => {
  switch (code) {
    case 1: return '已提交'
    case 21: return '等待中'
    case 22: return '重复任务'
    case 0: return '未提交'
    default: return code === undefined ? '—' : String(code)
  }
}

const columns = computed<Column[]>(() => {
  const base: Column[] = [{ key: 'submit_time', label: '提交时间', width: '160px' }]
  if (scope.value === 'all') {
    base.push({ key: 'username', label: '用户', width: '100px', hideOnMobile: true })
    base.push({ key: 'channel_id', label: '渠道', width: '80px', hideOnMobile: true })
  }
  base.push(
    { key: 'action', label: '类型', width: '100px' },
    { key: 'mj_id', label: '任务 ID', width: '160px' },
    { key: 'duration', label: '用时', align: 'right', width: '90px', hideOnMobile: true },
    { key: 'status', label: '状态', align: 'center', width: '100px' },
    { key: 'image', label: '图片', align: 'center', width: '80px' },
    { key: 'prompt', label: 'Prompt', width: '200px', hideOnMobile: true },
    { key: 'actions', label: '详情', align: 'right', width: '70px', sticky: true }
  )
  return base
})

function timestamp(dateString: string, endOfDay = false): number | undefined {
  if (!dateString) return undefined
  const ms = new Date(dateString + (endOfDay ? 'T23:59:59' : 'T00:00:00')).getTime()
  return Number.isFinite(ms) ? ms : undefined
}

async function load() {
  loading.value = true
  try {
    const path = scope.value === 'all' ? '/api/mj' : '/api/mj/self'
    const params: Record<string, string | number> = { p: page.value, page_size: pageSize.value }
    if (filters.mj_id) params.mj_id = filters.mj_id
    if (filters.action) params.action = filters.action
    const start = timestamp(filters.startTime)
    const end = timestamp(filters.endTime, true)
    if (start) params.start_timestamp = start
    if (end) params.end_timestamp = end
    const res = await api.get<{
      success?: boolean
      data?: { items?: MjLog[]; total?: number } | MjLog[]
    }>(path, params)
    const payload = res.data
    rows.value = Array.isArray(payload) ? payload : (payload?.items ?? [])
    total.value = (Array.isArray(payload) ? rows.value.length : payload?.total) ?? rows.value.length
  } catch (error) {
    toastFromError(error, '加载绘图日志失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function statusMeta(status?: string) {
  switch ((status || '').toUpperCase()) {
    case 'SUCCESS': return { text: '成功', variant: 'success' as const }
    case 'FAILURE':
    case 'FAILED': return { text: '失败', variant: 'danger' as const }
    case 'IN_PROGRESS': return { text: '进行中', variant: 'info' as const }
    case 'NOT_START': return { text: '排队中', variant: 'warning' as const }
    case 'SUBMITTED': return { text: '已提交', variant: 'info' as const }
    case 'MODAL': return { text: '待确认', variant: 'warning' as const }
    default: return { text: status || '未知', variant: 'outline' as const }
  }
}

function duration(row: MjLog) {
  if (!row.start_time) return '—'
  const end = row.finish_time || Date.now()
  return formatMs(end - row.start_time)
}

function timestampDisplay(value?: number) {
  if (!value) return '—'
  return formatDateTime(value < 1e12 ? Math.floor(value / 1000) : value)
}

function resetFilters() {
  filters.mj_id = ''
  filters.action = ''
  filters.startTime = ''
  filters.endTime = ''
  page.value = 1
  void load()
}

watch(scope, () => {
  page.value = 1
  void load()
})

async function copy(text: string, label: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = text
    toast.success(`${label}已复制`)
    window.setTimeout(() => {
      if (copiedKey.value === text) copiedKey.value = ''
    }, 1800)
  } catch {
    toast.error('复制失败')
  }
}

const detailOpen = ref(false)
const detail = ref<MjLog | null>(null)
const imageOpen = ref(false)
const imageUrl = ref('')
const promptOpen = ref(false)
const promptRow = ref<MjLog | null>(null)

function openDetail(row: MjLog) {
  detail.value = row
  detailOpen.value = true
}

function openPrompt(row: MjLog) {
  promptRow.value = row
  promptOpen.value = true
}

const detailRows = computed<LogDetailRow[]>(() => {
  const d = detail.value
  if (!d) return []
  return [
    { label: '任务 ID', value: d.mj_id || '—', copy: !!d.mj_id, mono: true },
    { label: '用户', value: d.username ? `${d.username} (#${d.user_id})` : `#${d.user_id}` },
    { label: '类型', value: actionLabel(d.action) },
    { label: '状态', value: statusMeta(d.status).text },
    { label: '渠道 ID', value: String(d.channel_id || '—'), mono: true },
    { label: '提交时间', value: timestampDisplay(d.submit_time), mono: true },
    { label: '用时', value: duration(d), mono: true },
    { label: '进度', value: d.progress || '—', mono: true },
    { label: '返回码', value: submitResultLabel(d.code), mono: true },
    ...(d.description ? [{ label: '描述', value: d.description }] : []),
  ]
})

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="绘图日志" description="查看 Midjourney 等异步绘图任务的执行记录" :icon="ImageIcon">
      <template #actions>
        <AppTabs v-if="auth.isAdmin" v-model="scope" :items="scopeTabs" />
        <AppButton size="sm" variant="outline" @click="load">
          <RotateCcw class="size-3.5" /> 刷新
        </AppButton>
      </template>
    </PageHeader>

    <LogSectionTabs />

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-end gap-3 border-b border-border px-4 py-3">
        <div class="w-48 space-y-1">
          <label class="text-[11px] text-muted-foreground">任务 ID</label>
          <AppInput v-model="filters.mj_id" placeholder="mj_id" />
        </div>
        <div class="w-32 space-y-1">
          <label class="text-[11px] text-muted-foreground">类型</label>
          <AppSelect v-model="filters.action" :options="actionOptions" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">开始日期</label>
          <AppInput v-model="filters.startTime" type="date" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">结束日期</label>
          <AppInput v-model="filters.endTime" type="date" />
        </div>
        <AppButton size="sm" @click="() => { page = 1; load() }">
          <Search class="size-3.5" /> 查询
        </AppButton>
        <AppButton size="sm" variant="ghost" @click="resetFilters">重置</AppButton>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          empty-title="暂无绘图记录"
          min-width="1000px"
          row-key="id"
        >
          <template #cell-submit_time="{ row }">
            <span class="whitespace-nowrap font-mono text-xs text-muted-foreground">
              {{ timestampDisplay((row as MjLog).submit_time) }}
            </span>
          </template>
          <template #cell-username="{ row }">
            <span class="text-xs text-muted-foreground">{{ (row as MjLog).username || `#${(row as MjLog).user_id}` }}</span>
          </template>
          <template #cell-channel_id="{ row }">
            <span class="font-mono text-xs text-muted-foreground">#{{ (row as MjLog).channel_id }}</span>
          </template>
          <template #cell-action="{ row }">
            <AppBadge variant="outline">{{ actionLabel((row as MjLog).action) }}</AppBadge>
          </template>
          <template #cell-mj_id="{ row }">
            <span class="flex items-center gap-1">
              <span class="block max-w-[150px] truncate font-mono text-xs" :title="(row as MjLog).mj_id">
                {{ (row as MjLog).mj_id || '—' }}
              </span>
              <button
                v-if="(row as MjLog).mj_id"
                type="button"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="复制任务 ID"
                @click.stop="copy((row as MjLog).mj_id, '任务 ID')"
              >
                <Check v-if="copiedKey === (row as MjLog).mj_id" class="size-3 text-success" />
                <Copy v-else class="size-3" />
              </button>
            </span>
          </template>
          <template #cell-duration="{ row }">
            <span class="text-xs text-muted-foreground">{{ duration(row as MjLog) }}</span>
          </template>
          <template #cell-status="{ row }">
            <AppBadge :variant="statusMeta((row as MjLog).status).variant">
              {{ statusMeta((row as MjLog).status).text }}
            </AppBadge>
          </template>
          <template #cell-image="{ row }">
            <button
              v-if="(row as MjLog).image_url"
              class="text-xs text-primary hover:underline"
              @click="imageUrl = (row as MjLog).image_url!; imageOpen = true"
            >
              查看
            </button>
            <span v-else class="text-xs text-muted-foreground">—</span>
          </template>
          <template #cell-prompt="{ row }">
            <button
              v-if="(row as MjLog).prompt"
              class="group flex max-w-[190px] items-center text-left text-xs"
              title="点击查看完整 Prompt"
              @click="openPrompt(row as MjLog)"
            >
              <span class="truncate text-muted-foreground group-hover:underline">{{ (row as MjLog).prompt }}</span>
            </button>
            <span v-else class="text-xs text-muted-foreground">—</span>
          </template>
          <template #cell-actions="{ row }">
            <AppButton variant="ghost" size="sm" @click="openDetail(row as MjLog)">查看</AppButton>
          </template>
        </DataTable>
      </div>

      <div class="border-t border-border px-4 py-2">
        <AppPagination
          :page="page"
          :page-size="pageSize"
          :total="total"
          @update:page="(v) => { page = v; load() }"
          @update:page-size="(v) => { pageSize = v; page = 1; load() }"
        />
      </div>
    </div>

    <AppDialog v-model="detailOpen" title="绘图任务详情" size="lg">
      <template v-if="detail">
        <div class="space-y-3">
          <LogDetailSection label="基本信息" :rows="detailRows" />

          <div v-if="detail.prompt" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold">Prompt</p>
              <AppButton variant="ghost" size="sm" @click="openPrompt(detail)">
                <Eye class="size-3.5" /> 查看对照
              </AppButton>
            </div>
            <pre class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs whitespace-pre-wrap break-all">{{ detail.prompt }}</pre>
            <pre v-if="detail.prompt_en" class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs whitespace-pre-wrap break-all">{{ detail.prompt_en }}</pre>
          </div>

          <div v-if="detail.fail_reason" class="space-y-1.5">
            <p class="text-xs font-semibold text-destructive">失败原因</p>
            <pre class="max-h-40 overflow-auto rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs whitespace-pre-wrap break-all text-destructive">{{ detail.fail_reason }}</pre>
          </div>

          <div v-if="detail.image_url" class="space-y-1.5">
            <p class="text-xs font-semibold">生成图片</p>
            <img :src="detail.image_url" alt="绘图结果" class="max-h-[50vh] w-full rounded-lg object-contain" />
          </div>

          <div class="flex flex-wrap gap-2">
            <AppButton variant="outline" size="sm" @click="copy(detail.mj_id, '任务 ID')">
              <Check v-if="copiedKey === detail.mj_id" class="size-3.5 text-success" />
              <Copy v-else class="size-3.5" /> 复制任务 ID
            </AppButton>
            <AppButton v-if="detail.image_url" variant="outline" size="sm" @click="imageUrl = detail.image_url!; imageOpen = true">
              <ImageIcon class="size-3.5" /> 查看大图
            </AppButton>
          </div>
        </div>
      </template>
    </AppDialog>

    <AppDialog v-model="imageOpen" title="查看图片" size="lg">
      <img v-if="imageUrl" :src="imageUrl" alt="绘图结果" class="max-h-[70vh] w-full rounded-lg object-contain" />
    </AppDialog>

    <LogPromptDialog
      v-model="promptOpen"
      :prompt="promptRow?.prompt || ''"
      :prompt-en="promptRow?.prompt_en"
    />
  </div>
</template>
