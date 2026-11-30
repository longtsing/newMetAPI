<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Search,
  UserRound,
} from 'lucide-vue-next'

import LogColumnSettings from '@/components/logs/LogColumnSettings.vue'
import LogDetailSection, { type LogDetailRow } from '@/components/logs/LogDetailSection.vue'
import LogUserInfoDialog from '@/components/logs/LogUserInfoDialog.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import LogSectionTabs from '@/components/layout/LogSectionTabs.vue'
import { api, buildQuery, getFreshAccessToken, type QueryValue } from '@/lib/api'
import { formatDateTime, formatLogQuota, formatNumber, formatQuota } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

interface LogItem {
  id: number
  user_id?: number
  type?: number
  created_at: number
  model_name?: string
  token_name?: string
  token_id?: number
  username?: string
  channel?: number
  channel_id?: number
  channel_name?: string
  ip?: string
  prompt_tokens?: number
  completion_tokens?: number
  quota?: number
  use_time?: number
  is_stream?: boolean
  content?: string
  other?: string | Record<string, unknown>
  request_id?: string
  upstream_request_id?: string
  success?: boolean
  group?: string
  [key: string]: unknown
}

interface LogStat {
  quota?: number
  rpm?: number
  tpm?: number
}

type OtherData = Record<string, unknown>

const auth = useAuthStore()
const system = useSystemStore()
const rows = ref<LogItem[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const type = ref('')
const exporting = ref(false)
const detailOpen = ref(false)
const detail = ref<LogItem | null>(null)
const stats = ref<LogStat>({})
const groupOptions = ref<string[]>([])

/** All / Only Mine 范围切换（仅管理员可用） */
const scope = ref<'all' | 'self'>('all')
const isAdminView = computed(() => auth.isAdmin && scope.value === 'all')
const scopeTabs = [
  { key: 'all', label: '全部' },
  { key: 'self', label: '仅自己' },
]

const filters = reactive({
  range: 'today',
  model: '',
  token: '',
  username: '',
  channel: '',
  group: '',
  requestId: '',
  upstreamRequestId: '',
  startDate: '',
  endDate: '',
  masked: true,
})

const tabs = [
  { key: '', label: '全部' },
  { key: '2', label: '消费' },
  { key: '5', label: '错误' },
  { key: '1', label: '充值' },
  { key: '3', label: '管理' },
  { key: '4', label: '系统' },
  { key: '6', label: '退款' },
  { key: '7', label: '登录' },
]

const rangeTabs = [
  { key: 'today', label: '今天' },
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: 'custom', label: '自定义' },
]

const allColumns = computed<Column[]>(() => {
  const base: Column[] = [
    { key: 'created_at', label: '时间', width: '150px' },
    { key: 'model', label: '模型', width: '150px' },
  ]
  if (isAdminView.value) base.push({ key: 'username', label: '用户', width: '90px', hideOnMobile: true })
  base.push(
    { key: 'quota', label: '额度', align: 'right', width: '90px' },
    { key: 'tokens', label: 'Tokens', align: 'right', width: '110px', hideOnMobile: true },
    { key: 'use_time', label: '用时', align: 'right', width: '80px', hideOnMobile: true },
    { key: 'type', label: '类型', align: 'center', width: '80px' },
    { key: 'actions', label: '详情', align: 'right', width: '70px', sticky: true }
  )
  return base
})

const columnStorageKey = computed(
  () => `usage-logs:common:${isAdminView.value ? 'admin' : 'self'}:column-visibility`
)
const visibleKeys = ref<string[]>([])

function loadColumnVisibility() {
  const defaults = allColumns.value.map((column) => column.key)
  try {
    const raw = localStorage.getItem(columnStorageKey.value)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    const valid = Array.isArray(parsed)
      ? defaults.filter((key) => (parsed as string[]).includes(key))
      : []
    visibleKeys.value = valid.length ? valid : defaults
  } catch {
    visibleKeys.value = defaults
  }
}

watch(visibleKeys, (next) => {
  try {
    localStorage.setItem(columnStorageKey.value, JSON.stringify(next))
  } catch {
    // 忽略本地存储不可用
  }
}, { deep: true })

const columns = computed<Column[]>(() =>
  allColumns.value.filter((column) => visibleKeys.value.includes(column.key))
)

// ---------------------------------------------------------------- 导出弹窗
const exportOpen = ref(false)
const exportRange = reactive({ start: '', end: '' })
const DAY_MS = 24 * 60 * 60 * 1000
const maxExportDays = computed(() => {
  const raw = system.status?.log_max_range_days
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 365
})
const exportEnabled = computed(
  () => isAdminView.value || system.status?.log_export_enabled !== false
)

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function toLocalInput(seconds?: number): string {
  if (!seconds) return ''
  const date = new Date(seconds * 1000)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInput(value: string): number | undefined {
  if (!value) return undefined
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined
}

const exportError = computed(() => {
  const start = fromLocalInput(exportRange.start)
  const end = fromLocalInput(exportRange.end)
  if (start === undefined || end === undefined) return ''
  if (end < start) return '结束时间不能早于开始时间'
  const effectiveEnd = Math.min(end * 1000, Date.now())
  if (effectiveEnd - start * 1000 > maxExportDays.value * DAY_MS) {
    return `时间范围不能超过 ${maxExportDays.value} 天`
  }
  return ''
})

const canExport = computed(
  () => !!exportRange.start && !!exportRange.end && !exportError.value && !exporting.value
)

function openExport() {
  if (!exportEnabled.value) {
    toast.warning('当前配置已关闭日志导出')
    return
  }
  const { start, end } = rangeTimestamps()
  exportRange.start = toLocalInput(start)
  exportRange.end = toLocalInput(end)
  exportOpen.value = true
}

function rangeTimestamps(): { start?: number; end?: number } {
  const now = new Date()
  if (filters.range === 'custom') {
    const start = filters.startDate ? new Date(`${filters.startDate}T00:00:00`).getTime() : undefined
    const end = filters.endDate ? new Date(`${filters.endDate}T23:59:59`).getTime() : undefined
    return {
      start: start && Number.isFinite(start) ? Math.floor(start / 1000) : undefined,
      end: end && Number.isFinite(end) ? Math.floor(end / 1000) : undefined,
    }
  }
  const days = filters.range === '7d' ? 7 : filters.range === '30d' ? 30 : 1
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  return {
    start: Math.floor(start.getTime() / 1000),
    end: Math.floor((now.getTime() + 3600_000) / 1000),
  }
}

function buildParams(withPaging: boolean): Record<string, QueryValue> {
  const params: Record<string, QueryValue> = {}
  if (withPaging) {
    params.p = page.value
    params.page_size = pageSize.value
  }
  if (type.value) params.type = Number(type.value)
  const { start, end } = rangeTimestamps()
  if (start) params.start_timestamp = start
  if (end) params.end_timestamp = end
  if (filters.model.trim()) params.model_name = filters.model.trim()
  if (filters.token.trim()) params.token_name = filters.token.trim()
  if (filters.group.trim()) params.group = filters.group.trim()
  if (isAdminView.value && filters.channel.trim()) params.channel = Number(filters.channel)
  if (filters.requestId.trim()) params.request_id = filters.requestId.trim()
  if (filters.upstreamRequestId.trim()) params.upstream_request_id = filters.upstreamRequestId.trim()
  if (isAdminView.value && filters.username.trim()) params.username = filters.username.trim()
  return params
}

function apiPath(suffix: 'stat' | 'export' | '' = '') {
  const base = isAdminView.value ? '/api/log' : '/api/log/self'
  return suffix ? `${base}/${suffix}` : base
}

async function loadGroups() {
  try {
    const res = await api.get<{ success?: boolean; data?: string[] | Record<string, unknown> }>('/api/user/self/groups')
    groupOptions.value = Array.isArray(res.data)
      ? res.data
      : Object.keys(res.data ?? {}).filter((key) => key !== 'auto')
  } catch {
    groupOptions.value = []
  }
}

async function load() {
  loading.value = true
  try {
    const [listRes, statRes] = await Promise.all([
      api.get<{ success?: boolean; data?: LogItem[] | { items?: LogItem[]; total?: number } }>(apiPath(), buildParams(true)),
      api.get<{ success?: boolean; data?: LogStat }>(apiPath('stat'), buildParams(false)),
    ])
    const payload = listRes.data
    if (Array.isArray(payload)) {
      rows.value = payload
      total.value = payload.length
    } else {
      rows.value = payload?.items ?? []
      total.value = payload?.total ?? rows.value.length
    }
    stats.value = statRes.data ?? {}
  } catch (error) {
    toastFromError(error, '加载日志失败')
    rows.value = []
    total.value = 0
    stats.value = {}
  } finally {
    loading.value = false
  }
}

const typeLabel = (value?: number) => {
  switch (value) {
    case 1: return { text: '充值', variant: 'success' as const }
    case 2: return { text: '消费', variant: 'default' as const }
    case 3: return { text: '管理', variant: 'info' as const }
    case 4: return { text: '系统', variant: 'outline' as const }
    case 5: return { text: '错误', variant: 'danger' as const }
    case 6: return { text: '退款', variant: 'warning' as const }
    case 7: return { text: '登录', variant: 'info' as const }
    default: return { text: '其他', variant: 'outline' as const }
  }
}

function displayValue(value: unknown, label: string): string {
  const text = value === undefined || value === null || value === '' ? '—' : String(value)
  if (!filters.masked) return text
  if (['token', '用户', '分组'].includes(label)) return text.length > 4 ? `${text.slice(0, 2)}***${text.slice(-2)}` : '***'
  return text
}

function csvCell(value: unknown): string {
  const raw = value === undefined || value === null ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw) ? `'${raw}` : raw
  return `"${safe.replaceAll('"', '""')}"`
}

function logToCsv(row: LogItem): string {
  const values = [
    row.created_at ? formatDateTime(row.created_at) : '',
    row.username,
    row.model_name,
    row.token_name,
    row.type,
    row.quota,
    row.prompt_tokens,
    row.completion_tokens,
    row.use_time,
    row.is_stream,
    row.channel ?? row.channel_id,
    row.group,
    row.request_id,
    row.upstream_request_id,
    row.ip,
    row.success,
    row.content,
  ]
  return values.map(csvCell).join(',')
}

async function runExport() {
  if (!canExport.value) return
  exporting.value = true
  try {
    const token = await getFreshAccessToken()
    const params = buildParams(false)
    params.start_timestamp = fromLocalInput(exportRange.start)
    params.end_timestamp = fromLocalInput(exportRange.end)
    const response = await fetch(`${apiPath('export')}${buildQuery(params)}`, {
      credentials: 'include',
      headers: {
        Accept: 'application/x-ndjson',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!response.ok || !response.body) throw new Error('导出失败')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const lines: string[] = []
    for (;;) {
      const { done, value } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const parts = buffer.split('\n')
      buffer = done ? '' : parts.pop() ?? ''
      for (const line of parts) {
        if (!line.trim()) continue
        try {
          const parsed = JSON.parse(line) as LogItem & { success?: boolean }
          if (typeof parsed.success === 'boolean') continue
          lines.push(logToCsv(parsed))
        } catch {
          // 忽略非 JSON 行
        }
      }
      if (done) break
    }
    const header = [
      '时间', '用户', '模型', '密钥', '类型', '额度', '输入 Token', '输出 Token', '用时',
      '流式', '渠道 ID', '分组', 'Request ID', 'Upstream Request ID', 'IP', '成功', '内容',
    ].map(csvCell).join(',')
    const blob = new Blob([`\uFEFF${[header, ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `usage-logs-${Date.now()}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success(`已导出 ${lines.length} 条日志`)
    exportOpen.value = false
  } catch (error) {
    toastFromError(error, '导出日志失败')
  } finally {
    exporting.value = false
  }
}

// ---------------------------------------------------------------- 详情弹窗
function parseOther(value: unknown): OtherData {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as OtherData
  }
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as OtherData) : {}
  } catch {
    return {}
  }
}

const detailOther = computed<OtherData>(() => parseOther(detail.value?.other))
const detailAdmin = computed<OtherData>(() => {
  const admin = detailOther.value.admin_info
  return admin && typeof admin === 'object' && !Array.isArray(admin) ? (admin as OtherData) : {}
})

function stringValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

async function copy(text: string, label: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${label}已复制`)
  } catch {
    toast.error('复制失败')
  }
}

function openDetail(row: LogItem) {
  detail.value = row
  detailOpen.value = true
}

const userInfoOpen = ref(false)
const selectedUserId = ref<number | null>(null)
function openUserInfo() {
  if (!detail.value?.user_id) {
    toast.info('该记录没有用户 ID')
    return
  }
  selectedUserId.value = detail.value.user_id
  userInfoOpen.value = true
}

const channelOpen = ref(false)
function openChannelInfo() {
  if (!detail.value || (!detail.value.channel && !detail.value.channel_id)) {
    toast.info('该记录没有渠道信息')
    return
  }
  channelOpen.value = true
}

const detailSections = computed<Array<{ label: string; rows: LogDetailRow[]; tone?: 'default' | 'danger' }>>(() => {
  const d = detail.value
  if (!d) return []
  const other = detailOther.value
  const admin = detailAdmin.value
  const sections: Array<{ label: string; rows: LogDetailRow[]; tone?: 'default' | 'danger' }> = []

  const overview: LogDetailRow[] = [
    { label: '时间', value: formatDateTime(d.created_at) },
    { label: '模型', value: displayValue(d.model_name, '模型'), mono: true },
    { label: '用户', value: d.username ? `${displayValue(d.username, '用户')} (#${d.user_id ?? '—'})` : `ID: ${d.user_id ?? '—'}` },
    { label: '密钥', value: displayValue(d.token_name, 'token'), copy: !!d.token_name, mono: true },
    { label: '渠道', value: d.channel_name ? `${d.channel ?? d.channel_id ?? '—'} (${d.channel_name})` : String(d.channel ?? d.channel_id ?? '—'), mono: true },
  ]
  const retryChain = Array.isArray(admin.use_channel)
    ? (admin.use_channel as unknown[]).map((item) => String(item)).join(' → ')
    : ''
  if (retryChain) overview.push({ label: '重试链', value: retryChain, copy: true, mono: true })
  if (d.group || other.group) overview.push({ label: '分组', value: displayValue(d.group || other.group, '分组'), mono: true })
  if (d.ip) overview.push({ label: 'IP 地址', value: d.ip, copy: true, mono: true })
  if ((d.use_time ?? 0) > 0) {
    const frt = asNumber(other.frt)
    overview.push({
      label: '响应时间',
      value: `${d.use_time}s${d.is_stream && frt ? ` (首字 ${(frt / 1000).toFixed(2)}s)` : ''}`,
    })
  }
  if (d.request_id) overview.push({ label: 'Request ID', value: d.request_id, copy: true, mono: true })
  if (d.upstream_request_id) overview.push({ label: 'Upstream Request ID', value: d.upstream_request_id, copy: true, mono: true })
  sections.push({ label: '概览', rows: overview })

  const conversion = Array.isArray(other.request_conversion)
    ? (other.request_conversion as unknown[]).filter(Boolean).map((item) => String(item))
    : []
  if (isAdminView.value && (other.request_path || conversion.length)) {
    sections.push({
      label: '请求信息',
      rows: [
        ...(other.request_path ? [{ label: '请求路径', value: stringValue(other.request_path), copy: true, mono: true }] : []),
        ...(conversion.length ? [{ label: '格式转换', value: conversion.length > 1 ? conversion.join(' → ') : '原生格式', copy: true, mono: true }] : []),
      ],
    })
  }

  const promptTokens = d.prompt_tokens ?? 0
  const completionTokens = d.completion_tokens ?? 0
  if (promptTokens > 0 || completionTokens > 0) {
    const tokenRows: LogDetailRow[] = [
      { label: '输入 Tokens', value: formatNumber(promptTokens), mono: true },
      { label: '输出 Tokens', value: formatNumber(completionTokens), mono: true },
    ]
    const cacheRead = asNumber(other.cache_tokens) ?? 0
    const cacheWrite = asNumber(other.cache_creation_tokens) ?? 0
    if (cacheRead > 0) tokenRows.push({ label: '缓存读取', value: formatNumber(cacheRead), mono: true })
    if (cacheWrite > 0) tokenRows.push({ label: '缓存写入', value: formatNumber(cacheWrite), mono: true })
    if (other.image_output !== undefined) tokenRows.push({ label: '图片 Tokens', value: formatNumber(asNumber(other.image_output) ?? 0), mono: true })
    sections.push({ label: 'Token 明细', rows: tokenRows })
  }

  const billingRows: LogDetailRow[] = []
  const mode = other.billing_mode === 'tiered_expr'
    ? '动态定价'
    : other.model_price !== undefined
      ? '按次计费'
      : '按量计费'
  billingRows.push({ label: '计费模式', value: mode })
  if (asNumber(other.model_ratio) !== undefined) billingRows.push({ label: '模型倍率', value: String(other.model_ratio), mono: true })
  if (asNumber(other.completion_ratio) !== undefined) billingRows.push({ label: '补全倍率', value: String(other.completion_ratio), mono: true })
  const groupRatio = asNumber(other.user_group_ratio) ?? asNumber(other.group_ratio)
  if (groupRatio !== undefined) billingRows.push({ label: '分组倍率', value: `${groupRatio}x`, mono: true })
  if (asNumber(other.model_price) !== undefined) billingRows.push({ label: '模型价格', value: String(other.model_price), mono: true })
  billingRows.push({ label: '本次费用', value: formatLogQuota(d.quota), mono: true })
  sections.push({ label: '计费详情', rows: billingRows })

  const stream = other.stream_status
  if (stream && typeof stream === 'object' && !Array.isArray(stream)) {
    const status = stream as OtherData
    if (status.status && status.status !== 'ok') {
      sections.push({
        label: '流式状态',
        tone: 'danger',
        rows: [
          { label: '状态', value: stringValue(status.status), mono: true },
          ...(status.end_reason ? [{ label: '结束原因', value: stringValue(status.end_reason) }] : []),
          ...(status.end_error ? [{ label: '结束错误', value: stringValue(status.end_error) }] : []),
          ...(Array.isArray(status.errors) ? [{ label: '错误明细', value: (status.errors as unknown[]).map(stringValue).join('\n') }] : []),
        ],
      })
    }
  }

  if (isAdminView.value && admin.reject_reason) {
    sections.push({ label: '拒绝原因', tone: 'danger', rows: [{ label: '原因', value: stringValue(admin.reject_reason) }] })
  }
  if (isAdminView.value && admin.task_plugin && typeof admin.task_plugin === 'object') {
    const plugin = admin.task_plugin as OtherData
    sections.push({
      label: '任务插件',
      rows: [
        { label: '名称', value: stringValue(plugin.name || plugin.key) },
        ...(plugin.key ? [{ label: 'Key', value: stringValue(plugin.key), mono: true }] : []),
        ...(plugin.version ? [{ label: '版本', value: stringValue(plugin.version), mono: true }] : []),
      ],
    })
  }
  return sections
})

const detailContent = computed(() => {
  const d = detail.value
  if (!d) return ''
  const parts = detailOther.value.content_parts
  if (Array.isArray(parts)) {
    const text = parts
      .map((part) => {
        if (!part || typeof part !== 'object') return ''
        const record = part as OtherData
        return stringValue(record.params ?? record.key ?? '')
      })
      .filter(Boolean)
      .join('\n')
    if (text) return text
  }
  return d.content || ''
})

function resetFilters() {
  filters.range = 'today'
  filters.model = ''
  filters.token = ''
  filters.username = ''
  filters.channel = ''
  filters.group = ''
  filters.requestId = ''
  filters.upstreamRequestId = ''
  filters.startDate = ''
  filters.endDate = ''
  filters.masked = true
  type.value = ''
  page.value = 1
  void load()
}

watch(type, () => {
  page.value = 1
  void load()
})

watch(scope, () => {
  page.value = 1
  loadColumnVisibility()
  void load()
})

function changePage(next: number) {
  page.value = next
  void load()
}

function changePageSize(next: number) {
  pageSize.value = next
  page.value = 1
  void load()
}

onMounted(() => {
  loadColumnVisibility()
  void system.load()
  void loadGroups()
  void load()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="使用日志"
      :description="isAdminView ? '查看全站调用与计费明细' : '查看当前账号的调用与计费明细'"
      :icon="FileText"
    >
      <template #actions>
        <AppTabs v-if="auth.isAdmin" v-model="scope" :items="scopeTabs" />
        <AppButton size="sm" variant="outline" :loading="exporting" @click="openExport">
          <Download class="size-3.5" /> 导出 CSV
        </AppButton>
        <AppButton size="sm" variant="outline" @click="load">刷新</AppButton>
      </template>
    </PageHeader>

    <LogSectionTabs />

    <div class="grid gap-3 sm:grid-cols-3">
      <div class="card-surface px-4 py-3">
        <p class="text-xs text-muted-foreground">区间消费</p>
        <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatQuota(stats.quota) }}</p>
      </div>
      <div class="card-surface px-4 py-3">
        <p class="text-xs text-muted-foreground">平均 RPM</p>
        <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatNumber(stats.rpm) }}</p>
      </div>
      <div class="card-surface px-4 py-3">
        <p class="text-xs text-muted-foreground">平均 TPM</p>
        <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatNumber(stats.tpm) }}</p>
      </div>
    </div>

    <div class="card-surface space-y-3 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <AppTabs v-model="filters.range" :items="rangeTabs" />
        <AppTabs v-model="type" :items="tabs" />
        <button
          class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :title="filters.masked ? '显示敏感信息' : '隐藏敏感信息'"
          :aria-label="filters.masked ? '显示敏感信息' : '隐藏敏感信息'"
          @click="filters.masked = !filters.masked"
        >
          <EyeOff v-if="filters.masked" class="size-4" />
          <Eye v-else class="size-4" />
        </button>
        <span class="text-xs text-muted-foreground">{{ filters.masked ? '已遮盖敏感信息' : '敏感信息可见' }}</span>
        <button class="ml-auto text-xs text-muted-foreground hover:text-foreground" @click="resetFilters">重置</button>
      </div>

      <div class="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <div class="relative">
          <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="filters.model" size="sm" placeholder="模型名" class="pl-8" />
        </div>
        <AppInput
          v-model="filters.token"
          size="sm"
          placeholder="密钥名称"
          :class="filters.masked && '[-webkit-text-security:disc]'"
        />
        <AppInput
          v-if="isAdminView"
          v-model="filters.username"
          size="sm"
          placeholder="用户名"
          :class="filters.masked && '[-webkit-text-security:disc]'"
        />
        <AppInput v-if="isAdminView" v-model="filters.channel" size="sm" placeholder="渠道 ID" />
        <AppSelect
          v-model="filters.group"
          size="sm"
          :class="filters.masked && '[-webkit-text-security:disc]'"
          :options="[{ label: '全部分组', value: '' }, ...groupOptions.map((item) => ({ label: item, value: item }))]"
        />
        <AppInput v-model="filters.requestId" size="sm" placeholder="Request ID" />
        <AppInput v-model="filters.upstreamRequestId" size="sm" placeholder="Upstream Request ID" />
        <template v-if="filters.range === 'custom'">
          <AppInput v-model="filters.startDate" type="date" size="sm" />
          <AppInput v-model="filters.endDate" type="date" size="sm" />
        </template>
      </div>
      <div class="flex items-center justify-end gap-2">
        <LogColumnSettings :columns="allColumns" v-model:visible-keys="visibleKeys" />
        <AppButton size="sm" @click="page = 1; load()">应用筛选</AppButton>
      </div>
    </div>

    <div class="card-surface p-0">
      <div class="flex items-center justify-between border-b border-border px-4 py-3">
        <p class="text-sm font-semibold">调用明细</p>
        <p class="text-xs text-muted-foreground">共 {{ total }} 条</p>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable :columns="columns" :rows="rows" :loading="loading" empty-title="暂无调用记录" min-width="1040px">
          <template #cell-created_at="{ row }">
            <span class="whitespace-nowrap text-xs text-muted-foreground">{{ formatDateTime(row.created_at) }}</span>
          </template>
          <template #cell-model="{ row }">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ displayValue(row.model_name, '模型') }}</p>
              <p class="truncate text-[11px] text-muted-foreground">{{ displayValue(row.token_name, 'token') }}</p>
            </div>
          </template>
          <template #cell-username="{ row }">
            <span class="text-xs text-muted-foreground">{{ displayValue(row.username, '用户') }}</span>
          </template>
          <template #cell-tokens="{ row }">
            <span class="font-mono text-xs text-muted-foreground">
              {{ formatNumber(row.prompt_tokens) }} / {{ formatNumber(row.completion_tokens) }}
            </span>
          </template>
          <template #cell-quota="{ row }">
            <span class="tabular-nums">{{ formatLogQuota(row.quota) }}</span>
          </template>
          <template #cell-use_time="{ row }">
            <span class="text-xs text-muted-foreground">
              {{ row.use_time ? `${row.use_time}s` : '—' }}
              <span v-if="row.is_stream" class="ml-1">流式</span>
            </span>
          </template>
          <template #cell-type="{ row }">
            <AppBadge :variant="typeLabel(row.type).variant">{{ typeLabel(row.type).text }}</AppBadge>
          </template>
          <template #cell-actions="{ row }">
            <AppButton variant="ghost" size="sm" @click="openDetail(row)">详情</AppButton>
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

    <!-- 导出弹窗：时间范围 + 最大天数校验 -->
    <AppDialog
      v-model="exportOpen"
      title="导出日志"
      description="选择时间范围，最多可导出指定天数内的记录；当前页面的其他筛选条件也会生效。"
      size="sm"
    >
      <div class="space-y-3">
        <div class="space-y-1">
          <label class="text-xs text-muted-foreground">开始时间</label>
          <AppInput v-model="exportRange.start" type="datetime-local" size="sm" />
        </div>
        <div class="space-y-1">
          <label class="text-xs text-muted-foreground">结束时间</label>
          <AppInput v-model="exportRange.end" type="datetime-local" size="sm" />
        </div>
        <p class="text-[11px] text-muted-foreground">最大范围：{{ maxExportDays }} 天</p>
        <p v-if="exportError" class="text-xs text-destructive">{{ exportError }}</p>
        <p v-if="exporting" class="text-xs text-muted-foreground">正在导出，请稍候…</p>
      </div>
      <template #footer>
        <AppButton variant="outline" size="sm" @click="exportOpen = false">取消</AppButton>
        <AppButton size="sm" :disabled="!canExport" :loading="exporting" @click="runExport">导出</AppButton>
      </template>
    </AppDialog>

    <!-- 详情弹窗：多分组字段 + 复制操作 -->
    <AppDialog v-model="detailOpen" title="日志详情" size="lg">
      <template v-if="detail">
        <div class="space-y-3">
          <LogDetailSection
            v-for="section in detailSections"
            :key="section.label"
            :label="section.label"
            :rows="section.rows"
            :tone="section.tone"
          />

          <div v-if="detailContent" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold">内容 / 失败原因</p>
              <AppButton variant="ghost" size="sm" @click="copy(detailContent, '内容')">
                <Copy class="size-3.5" /> 复制
              </AppButton>
            </div>
            <pre class="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-[11px] whitespace-pre-wrap break-all">{{ detailContent }}</pre>
          </div>

          <div class="flex flex-wrap gap-2 pt-1">
            <AppButton variant="outline" size="sm" @click="openUserInfo">
              <UserRound class="size-3.5" /> 用户信息
            </AppButton>
            <AppButton variant="outline" size="sm" @click="openChannelInfo">渠道详情</AppButton>
            <AppButton
              v-if="detail.token_name"
              variant="outline"
              size="sm"
              @click="copy(displayValue(detail.token_name, 'token'), 'Token 名称')"
            >
              <Copy class="size-3.5" /> 复制 Token
            </AppButton>
          </div>

          <details>
            <summary class="cursor-pointer text-xs text-muted-foreground">原始记录</summary>
            <pre class="mt-2 max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]">{{ JSON.stringify(detail, null, 2) }}</pre>
          </details>
        </div>
      </template>
    </AppDialog>

    <LogUserInfoDialog v-model="userInfoOpen" :user-id="selectedUserId" />

    <AppDialog v-model="channelOpen" title="渠道详情" size="sm">
      <template v-if="detail">
        <div class="space-y-2 text-sm">
          <p class="flex justify-between gap-4">
            <span class="text-muted-foreground">渠道 ID</span>
            <span class="font-mono">{{ detail.channel ?? detail.channel_id ?? '—' }}</span>
          </p>
          <p class="flex justify-between gap-4">
            <span class="text-muted-foreground">渠道名称</span>
            <span>{{ detail.channel_name || '—' }}</span>
          </p>
          <template v-if="detailAdmin.use_channel && Array.isArray(detailAdmin.use_channel)">
            <p class="flex justify-between gap-4">
              <span class="text-muted-foreground">重试链</span>
              <span class="font-mono">{{ (detailAdmin.use_channel as unknown[]).join(' → ') }}</span>
            </p>
          </template>
          <template v-if="detailAdmin.channel_affinity && typeof detailAdmin.channel_affinity === 'object'">
            <div class="rounded-lg border border-border bg-muted/30 p-3 text-xs">
              <p class="mb-1.5 font-medium">渠道亲和信息</p>
              <p v-for="(value, key) in (detailAdmin.channel_affinity as OtherData)" :key="key" class="flex justify-between gap-3 py-0.5">
                <span class="text-muted-foreground">{{ key }}</span>
                <span class="truncate font-mono">{{ stringValue(value) }}</span>
              </p>
            </div>
          </template>
        </div>
      </template>
    </AppDialog>
  </div>
</template>
