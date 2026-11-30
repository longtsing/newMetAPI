<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  ListTodo,
  LoaderCircle,
  Music,
  RotateCcw,
  Search,
  Video,
} from 'lucide-vue-next'

import LogDetailSection, { type LogDetailRow } from '@/components/logs/LogDetailSection.vue'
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
import { formatDateTime, formatMs, formatQuota } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface TaskLog {
  id: number
  user_id: number
  username?: string
  platform: string
  task_id: string
  action: string
  channel_id: number
  group: string
  quota: number
  submit_time: number
  start_time?: number
  finish_time?: number
  progress?: string
  fail_reason?: string
  status: string
  properties?: {
    input?: string
    upstream_model_name?: string
    origin_model_name?: string
  }
  data?: unknown
  result_discarded?: boolean
  created_at?: number
  updated_at?: number
  admin_info?: {
    request_id?: string
    request_path?: string
    task_plugin?: { key?: string; name?: string; version?: string; author?: { name?: string; url?: string } }
  }
  root_info?: {
    task_plugin?: { api_version?: number; generation?: number }
    upstream_task_id?: string
    node_name?: string
  }
}

type TaskArtifactType = 'image' | 'video' | 'audio' | 'file'
interface TaskArtifact {
  key: string
  type: TaskArtifactType
  content_url: string
  mime_type?: string
}
interface ArtifactsResponse {
  artifacts?: TaskArtifact[] | Record<string, unknown>
  legacy_content_url?: string
  legacy_audio_clips?: unknown
}

const auth = useAuthStore()
const rows = ref<TaskLog[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const scope = ref(auth.isAdmin ? 'all' : 'self')

const filters = reactive({
  task_id: '',
  channel_id: '',
  platform: '',
  status: '',
  action: '',
  startTime: '',
  endTime: '',
})

const scopeTabs = [
  { key: 'all', label: '全部' },
  { key: 'self', label: '仅自己' },
]

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '成功', value: 'SUCCESS' },
  { label: '失败', value: 'FAILURE' },
  { label: '进行中', value: 'IN_PROGRESS' },
  { label: '排队中', value: 'QUEUED' },
  { label: '已提交', value: 'SUBMITTED' },
]

const platformOptions = [
  { label: '全部平台', value: '' },
  { label: 'Suno', value: 'suno' },
  { label: 'SunoAPI', value: 'sunoapi' },
  { label: 'Kling', value: 'kling' },
  { label: 'Runway', value: 'runway' },
  { label: 'Luma', value: 'luma' },
  { label: 'Viggle', value: 'viggle' },
]

const columns = computed<Column[]>(() => {
  const base: Column[] = [{ key: 'created_at', label: '提交时间', width: '160px' }]
  if (scope.value === 'all') {
    base.push({ key: 'username', label: '用户', width: '100px', hideOnMobile: true })
  }
  base.push(
    { key: 'task_id', label: '任务 ID', width: '170px' },
    { key: 'action', label: '动作', width: '120px' },
    { key: 'platform', label: '平台', width: '100px', hideOnMobile: true },
    { key: 'status', label: '状态', align: 'center', width: '100px' },
    { key: 'quota', label: '额度', align: 'right', width: '90px', hideOnMobile: true },
    { key: 'duration', label: '用时', align: 'right', width: '80px', hideOnMobile: true },
    { key: 'actions', label: '详情', align: 'right', width: '70px', sticky: true }
  )
  return base
})

function timestamp(dateString: string, endOfDay = false): number | undefined {
  if (!dateString) return undefined
  const ms = new Date(dateString + (endOfDay ? 'T23:59:59' : 'T00:00:00')).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined
}

async function load() {
  loading.value = true
  try {
    const path = scope.value === 'all' ? '/api/task' : '/api/task/self'
    const params: Record<string, string | number> = {
      p: page.value,
      page_size: pageSize.value,
    }
    if (filters.task_id) params.task_id = filters.task_id
    if (filters.platform) params.platform = filters.platform
    if (filters.status) params.status = filters.status
    if (filters.action) params.action = filters.action
    if (scope.value === 'all' && filters.channel_id) params.channel_id = filters.channel_id
    const start = timestamp(filters.startTime)
    const end = timestamp(filters.endTime, true)
    if (start) params.start_timestamp = start
    if (end) params.end_timestamp = end

    const res = await api.get<{
      success: boolean
      data?: { items: TaskLog[]; total: number; page: number; page_size: number }
    }>(path, params)
    rows.value = res.data?.items ?? []
    total.value = res.data?.total ?? rows.value.length
  } catch (error) {
    toastFromError(error, '加载任务日志失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const statusMeta = (status?: string) => {
  switch ((status || '').toUpperCase()) {
    case 'SUCCESS':
      return { text: '成功', variant: 'success' as const }
    case 'FAILURE':
    case 'FAILED':
      return { text: '失败', variant: 'danger' as const }
    case 'IN_PROGRESS':
    case 'RUNNING':
      return { text: '进行中', variant: 'info' as const }
    case 'QUEUED':
    case 'NOT_START':
      return { text: '排队中', variant: 'warning' as const }
    case 'SUBMITTED':
      return { text: '已提交', variant: 'info' as const }
    default:
      return { text: status || '未知', variant: 'outline' as const }
  }
}

const actionLabel = (action?: string) => {
  switch (action) {
    case 'MUSIC': return '生成音乐'
    case 'LYRICS': return '生成歌词'
    case 'generate': return '图生视频'
    case 'textGenerate': return '文生视频'
    case 'firstTailGenerate': return '首尾帧生视频'
    case 'referenceGenerate': return '参照生视频'
    case 'remixGenerate': return '视频 Remix'
    default: return action || '—'
  }
}

const duration = (row: TaskLog) => {
  if (!row.start_time) return '—'
  const end = row.finish_time || Math.floor(Date.now() / 1000)
  return formatMs((end - row.start_time) * 1000)
}

const taskTimestamp = (value?: number) => (value ? formatDateTime(value) : '—')

function resetFilters() {
  filters.task_id = ''
  filters.channel_id = ''
  filters.platform = ''
  filters.status = ''
  filters.action = ''
  filters.startTime = ''
  filters.endTime = ''
  page.value = 1
  void load()
}

function changePage(next: number) {
  page.value = next
  void load()
}

function changePageSize(next: number) {
  pageSize.value = next
  page.value = 1
  void load()
}

watch(scope, () => {
  page.value = 1
  void load()
})

// ---------------------------------------------------------------- 详情与产物
const detailOpen = ref(false)
const detail = ref<TaskLog | null>(null)
const artifacts = ref<ArtifactsResponse | null>(null)
const artifactsLoading = ref(false)
const artifactsError = ref(false)
const mediaFailed = reactive<Record<string, boolean>>({})
const mediaRevision = reactive<Record<string, number>>({})
const copiedKey = ref('')

// 仅在任务成功且结果未被丢弃时，产物才会持久化
const shouldLoadArtifacts = computed(() => {
  const d = detail.value
  if (!d) return false
  return d.status?.toUpperCase() === 'SUCCESS' && d.result_discarded !== true
})

async function openDetail(row: TaskLog) {
  detail.value = row
  detailOpen.value = true
  artifacts.value = null
  artifactsError.value = false
  Object.keys(mediaFailed).forEach((key) => delete mediaFailed[key])
  if (!shouldLoadArtifacts.value || !row.task_id) return
  artifactsLoading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: ArtifactsResponse }>(
      `/api/task/${encodeURIComponent(row.task_id)}/artifacts`
    )
    artifacts.value = res.data ?? null
  } catch (error) {
    artifactsError.value = true
    toastFromError(error, '加载任务产物失败')
  } finally {
    artifactsLoading.value = false
  }
}

const artifactTypes: TaskArtifactType[] = ['image', 'video', 'audio', 'file']

function inferArtifactType(url: string): TaskArtifactType {
  const path = url.split('?')[0].toLowerCase()
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(path)) return 'image'
  if (/\.(mp4|webm|mov|m4v)$/.test(path)) return 'video'
  if (/\.(mp3|wav|ogg|m4a|flac|aac)$/.test(path)) return 'audio'
  return 'file'
}

function normalizeArtifact(item: unknown, index: number): TaskArtifact | null {
  if (typeof item === 'string') {
    return { key: `产物 ${index + 1}`, type: inferArtifactType(item), content_url: item }
  }
  if (!item || typeof item !== 'object') return null
  const record = item as Record<string, unknown>
  const url = String(record.content_url ?? record.url ?? record.path ?? '')
  if (!url) return null
  const rawType = String(record.type ?? '')
  const type = artifactTypes.includes(rawType as TaskArtifactType)
    ? (rawType as TaskArtifactType)
    : inferArtifactType(url)
  return {
    key: String(record.key ?? record.name ?? record.filename ?? `产物 ${index + 1}`),
    type,
    content_url: url,
    mime_type: record.mime_type ? String(record.mime_type) : undefined,
  }
}

const artifactList = computed<TaskArtifact[]>(() => {
  const raw = artifacts.value?.artifacts
  const values = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : []
  return values
    .slice(0, 64)
    .map((item, index) => normalizeArtifact(item, index))
    .filter((item): item is TaskArtifact => item !== null)
})

const legacyContentUrl = computed(() => artifacts.value?.legacy_content_url || '')

function retryLoadArtifacts() {
  if (!detail.value?.task_id) return
  void openDetail(detail.value)
}

function retryMedia(key: string) {
  mediaFailed[key] = false
  mediaRevision[key] = (mediaRevision[key] || 0) + 1
}

function artifactIcon(type: TaskArtifactType) {
  switch (type) {
    case 'image': return ImageIcon
    case 'video': return Video
    case 'audio': return Music
    default: return FileText
  }
}

function artifactTypeLabel(type: TaskArtifactType): string {
  switch (type) {
    case 'image': return '图片'
    case 'video': return '视频'
    case 'audio': return '音频'
    default: return '文件'
  }
}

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

const basicRows = computed<LogDetailRow[]>(() => {
  const d = detail.value
  if (!d) return []
  return [
    { label: '任务 ID', value: d.task_id || '—', copy: !!d.task_id, mono: true },
    { label: '平台', value: d.platform || '—', mono: true },
    { label: '动作', value: actionLabel(d.action) },
    { label: '状态', value: statusMeta(d.status).text },
    { label: '进度', value: d.progress || '—', mono: true },
    { label: '提交时间', value: taskTimestamp(d.submit_time || d.created_at), mono: true },
    { label: '开始时间', value: taskTimestamp(d.start_time), mono: true },
    { label: '完成时间', value: taskTimestamp(d.finish_time), mono: true },
    ...(d.properties?.origin_model_name ? [{ label: '原始模型', value: d.properties.origin_model_name, mono: true }] : []),
    ...(d.properties?.upstream_model_name ? [{ label: '实际模型', value: d.properties.upstream_model_name, mono: true }] : []),
    ...(d.fail_reason ? [{ label: '失败原因', value: d.fail_reason }] : []),
  ]
})

const adminRows = computed<LogDetailRow[]>(() => {
  const d = detail.value
  if (!d) return []
  const plugin = d.admin_info?.task_plugin
  return [
    { label: '用户', value: d.username ? `${d.username} (#${d.user_id})` : `#${d.user_id}` },
    { label: '渠道 ID', value: String(d.channel_id || '—'), mono: true },
    { label: '分组', value: d.group || '—' },
    { label: '额度', value: formatQuota(d.quota), mono: true },
    ...(d.admin_info?.request_id ? [{ label: 'Request ID', value: d.admin_info.request_id, copy: true, mono: true }] : []),
    ...(d.admin_info?.request_path ? [{ label: '请求路径', value: d.admin_info.request_path, copy: true, mono: true }] : []),
    ...(plugin?.name || plugin?.key ? [{ label: '任务插件', value: plugin.name || plugin.key || '', mono: true }] : []),
    ...(plugin?.key ? [{ label: '插件 Key', value: plugin.key, copy: true, mono: true }] : []),
    ...(plugin?.version ? [{ label: '插件版本', value: plugin.version, mono: true }] : []),
  ]
})

const rootRows = computed<LogDetailRow[]>(() => {
  const d = detail.value
  if (!d?.root_info) return []
  const runtime = d.root_info.task_plugin
  return [
    ...(runtime?.api_version !== undefined ? [{ label: 'API 版本', value: String(runtime.api_version), mono: true }] : []),
    ...(runtime?.generation !== undefined ? [{ label: '插件代际', value: String(runtime.generation), mono: true }] : []),
    ...(d.root_info.upstream_task_id ? [{ label: '上游任务 ID', value: d.root_info.upstream_task_id, copy: true, mono: true }] : []),
    ...(d.root_info.node_name ? [{ label: '节点名称', value: d.root_info.node_name, copy: true, mono: true }] : []),
  ]
})

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="任务日志"
      description="查看异步生成类任务（图片、视频、音乐等）的执行记录"
      :icon="ListTodo"
    >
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
        <div class="w-52 space-y-1">
          <label class="text-[11px] text-muted-foreground">任务 ID</label>
          <AppInput v-model="filters.task_id" placeholder="task_id" />
        </div>
        <div v-if="scope === 'all'" class="w-32 space-y-1">
          <label class="text-[11px] text-muted-foreground">渠道 ID</label>
          <AppInput v-model="filters.channel_id" placeholder="channel_id" />
        </div>
        <div class="w-36 space-y-1">
          <label class="text-[11px] text-muted-foreground">状态</label>
          <AppSelect v-model="filters.status" :options="statusOptions" size="sm" />
        </div>
        <div class="w-36 space-y-1">
          <label class="text-[11px] text-muted-foreground">平台</label>
          <AppSelect v-model="filters.platform" :options="platformOptions" size="sm" />
        </div>
        <div class="w-32 space-y-1">
          <label class="text-[11px] text-muted-foreground">动作</label>
          <AppInput v-model="filters.action" placeholder="如 MUSIC" />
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
          empty-title="暂无任务记录"
          min-width="1000px"
        >
          <template #cell-created_at="{ row }">
            <span class="whitespace-nowrap font-mono text-xs text-muted-foreground">
              {{ formatDateTime((row as TaskLog).submit_time || (row as TaskLog).created_at) }}
            </span>
          </template>
          <template #cell-username="{ row }">
            <span class="text-xs text-muted-foreground">{{ (row as TaskLog).username || `#${(row as TaskLog).user_id}` }}</span>
          </template>
          <template #cell-task_id="{ row }">
            <span class="flex items-center gap-1">
              <span class="block max-w-[160px] truncate font-mono text-xs" :title="(row as TaskLog).task_id">
                {{ (row as TaskLog).task_id || '—' }}
              </span>
              <button
                v-if="(row as TaskLog).task_id"
                type="button"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="复制任务 ID"
                @click.stop="copy((row as TaskLog).task_id, '任务 ID')"
              >
                <Check v-if="copiedKey === (row as TaskLog).task_id" class="size-3 text-success" />
                <Copy v-else class="size-3" />
              </button>
            </span>
          </template>
          <template #cell-action="{ row }">
            <span class="text-xs font-medium">{{ actionLabel((row as TaskLog).action) }}</span>
          </template>
          <template #cell-platform="{ row }">
            <AppBadge variant="outline">{{ (row as TaskLog).platform || '—' }}</AppBadge>
          </template>
          <template #cell-status="{ row }">
            <AppBadge :variant="statusMeta((row as TaskLog).status).variant">{{ statusMeta((row as TaskLog).status).text }}</AppBadge>
          </template>
          <template #cell-quota="{ row }">
            <span class="tabular-nums">{{ formatQuota((row as TaskLog).quota) }}</span>
          </template>
          <template #cell-duration="{ row }">
            <span class="text-xs text-muted-foreground">{{ duration(row as TaskLog) }}</span>
          </template>
          <template #cell-actions="{ row }">
            <AppButton variant="ghost" size="sm" @click="openDetail(row as TaskLog)">查看</AppButton>
          </template>
        </DataTable>
      </div>

      <div class="border-t border-border px-4 py-2">
        <AppPagination
          :page="page"
          :page-size="pageSize"
          :total="total"
          @update:page="changePage"
          @update:page-size="changePageSize"
        />
      </div>
    </div>

    <AppDialog v-model="detailOpen" title="任务详情" size="lg">
      <template v-if="detail">
        <div class="space-y-3">
          <LogDetailSection label="基本信息" :rows="basicRows" />
          <LogDetailSection v-if="scope === 'all' && adminRows.length" label="管理员信息" :rows="adminRows" />
          <LogDetailSection v-if="auth.isRoot && rootRows.length" label="Root 诊断" :rows="rootRows" />

          <div v-if="detail.properties?.input" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold">输入内容</p>
              <AppButton variant="ghost" size="sm" @click="copy(detail.properties.input || '', '输入内容')">
                <Copy class="size-3.5" /> 复制
              </AppButton>
            </div>
            <pre class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs whitespace-pre-wrap break-all">{{ detail.properties.input }}</pre>
          </div>

          <div v-if="detail.data" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold">任务数据</p>
              <AppButton variant="ghost" size="sm" @click="copy(JSON.stringify(detail.data, null, 2), '任务数据')">
                <Copy class="size-3.5" /> 复制
              </AppButton>
            </div>
            <pre class="max-h-52 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-[11px] whitespace-pre-wrap break-all">{{ JSON.stringify(detail.data, null, 2) }}</pre>
          </div>

          <div v-if="shouldLoadArtifacts" class="space-y-2">
            <p class="text-xs font-semibold">任务产物</p>

            <div
              v-if="artifactsLoading"
              class="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-6 text-xs text-muted-foreground"
            >
              <LoaderCircle class="size-4 animate-spin" /> 正在加载任务产物…
            </div>

            <div
              v-else-if="artifactsError"
              class="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
            >
              <AlertCircle class="size-4 shrink-0" />
              <span class="flex-1">产物加载失败，暂时无法预览。</span>
              <AppButton variant="outline" size="sm" @click="retryLoadArtifacts">重试</AppButton>
            </div>

            <div
              v-else-if="artifactList.length"
              class="grid gap-3"
              :class="artifactList.length > 1 ? 'sm:grid-cols-2' : ''"
            >
              <div
                v-for="artifact in artifactList"
                :key="artifact.key"
                class="overflow-hidden rounded-lg border border-border"
              >
                <div class="flex items-center gap-1.5 border-b border-border px-3 py-2">
                  <component :is="artifactIcon(artifact.type)" class="size-3.5 shrink-0 text-muted-foreground" />
                  <span class="shrink-0 text-xs font-medium">{{ artifactTypeLabel(artifact.type) }}</span>
                  <span class="truncate font-mono text-[11px] text-muted-foreground" :title="artifact.key">
                    {{ artifact.key }}
                  </span>
                </div>
                <div class="p-3">
                  <div
                    v-if="mediaFailed[artifact.key]"
                    class="flex flex-wrap items-center gap-2 rounded-md bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive"
                  >
                    <AlertCircle class="size-3.5 shrink-0" />
                    <span class="flex-1">预览失败</span>
                    <AppButton variant="outline" size="sm" @click="retryMedia(artifact.key)">重试</AppButton>
                  </div>
                  <img
                    v-else-if="artifact.type === 'image'"
                    :key="mediaRevision[artifact.key] || 0"
                    :src="artifact.content_url"
                    :alt="artifact.key"
                    loading="lazy"
                    class="max-h-[50vh] w-full rounded-md object-contain"
                    @error="mediaFailed[artifact.key] = true"
                  />
                  <video
                    v-else-if="artifact.type === 'video'"
                    :key="mediaRevision[artifact.key] || 0"
                    :src="artifact.content_url"
                    controls
                    preload="metadata"
                    class="max-h-[50vh] w-full rounded-md bg-black"
                    @error="mediaFailed[artifact.key] = true"
                  />
                  <audio
                    v-else-if="artifact.type === 'audio'"
                    :key="mediaRevision[artifact.key] || 0"
                    :src="artifact.content_url"
                    controls
                    preload="none"
                    class="w-full"
                    @error="mediaFailed[artifact.key] = true"
                  />
                  <div
                    v-else
                    class="flex min-h-20 items-center justify-center rounded-md bg-muted/40 text-muted-foreground"
                  >
                    <FileText class="size-6" />
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
                  <span v-if="artifact.mime_type" class="truncate font-mono text-[11px] text-muted-foreground">
                    {{ artifact.mime_type }}
                  </span>
                  <span v-else></span>
                  <a
                    :href="artifact.content_url"
                    :download="artifact.key"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Download class="size-3.5" /> 下载
                  </a>
                </div>
              </div>
            </div>

            <div v-else-if="legacyContentUrl">
              <video
                :key="mediaRevision.legacy || 0"
                :src="legacyContentUrl"
                controls
                preload="metadata"
                class="max-h-[50vh] w-full rounded-md bg-black"
                @error="mediaFailed.legacy = true"
              />
              <p v-if="mediaFailed.legacy" class="mt-1.5 text-[11px] text-destructive">
                视频预览失败
                <AppButton variant="ghost" size="sm" @click="retryMedia('legacy')">重试</AppButton>
              </p>
            </div>

            <div v-else class="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
              暂无产物
            </div>
          </div>

          <div v-if="detail.result_discarded" class="text-[11px] text-muted-foreground">
            结果已随 API 响应返回，未保存为产物。
          </div>

          <div class="flex flex-wrap gap-2">
            <AppButton variant="outline" size="sm" @click="copy(detail.task_id, '任务 ID')">
              <Check v-if="copiedKey === detail.task_id" class="size-3.5 text-success" />
              <Copy v-else class="size-3.5" /> 复制任务 ID
            </AppButton>
          </div>
        </div>
      </template>
    </AppDialog>
  </div>
</template>
