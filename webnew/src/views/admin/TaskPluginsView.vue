<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  CircleHelp,
  PlugZap,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import MarketplaceSources from '@/components/admin/MarketplaceSources.vue'
import PluginMarketplace from '@/components/admin/PluginMarketplace.vue'
import PluginDocumentPreview from '@/components/admin/plugins/PluginDocumentPreview.vue'
import UsageSchemaTable from '@/components/admin/plugins/UsageSchemaTable.vue'
import PluginIcon from '@/components/admin/plugins/PluginIcon.vue'
import PluginSandbox from '@/components/admin/plugins/PluginSandbox.vue'
import SourceDiff from '@/components/admin/plugins/SourceDiff.vue'
import {
  encodePluginIconFile,
  PluginIconFileError,
} from '@/components/admin/plugins/plugin-icon'
import {
  fetchMarketplaceIndex,
  findRevokedEntry,
  isStaleFactoryOverride,
  type MarketplaceIndex,
  type MarketplacePlugin,
} from '@/components/admin/plugins/marketplace'
import { api, ApiError, type ApiResponse } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'

interface PluginMeta {
  key: string
  name: string
  name_i18n?: Record<string, string>
  description?: string | Record<string, string>
  version: string
  author?: { name: string; url?: string }
  icon?: string
  website?: string
  channelTypes?: number[] | null
  models?: string[] | null
  routes?: { method: string; path: string; type: string; models?: string[] }[]
  fetchMode?: string
  transform?: boolean
  task?: boolean
  provider?: boolean
  usageSchema?: Record<string, unknown>
  usageProfiles?: Array<{
    models: string[]
    schema: Record<string, unknown>
    examples?: Array<{ label: string; facts: Record<string, unknown> }> | null
  }>
}

interface TaskPluginItem {
  meta: PluginMeta
  factory_meta?: PluginMeta
  source: 'factory' | 'override' | 'override_over_factory'
  enabled: boolean
  active: boolean
  source_hash: string
  has_icon?: boolean
  remark: string
  runtime_status: string
  runtime_error?: string
  channel_count: number
  in_flight_count: number
  skipped_routes?: string[]
  transform_hooks?: string[] | null
  task?: boolean
  provider?: boolean
  login?: boolean
  refresh?: boolean
  transform?: boolean
}

interface PluginRecord {
  id: number
  key: string
  version: string
  source: string
  enabled: boolean
  active: boolean
  created_at: number
  remark: string
}

interface TaskPluginDetail {
  meta: PluginMeta
  source: string
  source_hash?: string
  layer?: string
  has_icon?: boolean
  plugin?: PluginRecord
  pricing_issues?: unknown[]
  skipped_routes?: string[]
  transform_hooks?: string[] | null
}

interface PluginUsage {
  channels: Array<{ id: number; name: string }>
  in_flight_count: number
}

interface MarketplaceSource {
  name: string
  index_url: string
}

const tab = ref('installed')
const tabs = [
  { key: 'installed', label: '已安装' },
  { key: 'marketplace', label: '插件市场' },
]

const plugins = ref<TaskPluginItem[]>([])
const loading = ref(false)
const enabled = ref(false)
const enabledLoading = ref(false)
const kindFilter = ref('')
const kindOptions = [
  { label: '全部类型', value: '' },
  { label: '任务插件', value: 'task' },
  { label: '服务商插件', value: 'provider' },
  { label: '请求处理', value: 'transform' },
]
const runtime = ref<Record<string, unknown> | null>(null)
const communityIndex = ref<MarketplaceIndex | undefined>(undefined)

const columns: Column[] = [
  { key: 'name', label: '插件', width: '240px' },
  { key: 'key', label: 'Key', width: '140px', hideOnMobile: true },
  { key: 'version', label: '版本', width: '90px' },
  { key: 'kind', label: '类型', width: '130px', hideOnMobile: true },
  { key: 'source', label: '来源', width: '100px', hideOnMobile: true },
  { key: 'runtime', label: '运行状态', width: '120px' },
  { key: 'usage', label: '渠道 / 任务', align: 'center', width: '110px', hideOnMobile: true },
  { key: 'actions', label: '操作', align: 'right', width: '180px', sticky: true },
]

const filteredPlugins = computed(() => {
  if (!kindFilter.value) return plugins.value
  return plugins.value.filter((item) => {
    if (kindFilter.value === 'task') return item.task !== false
    if (kindFilter.value === 'provider') return item.provider === true
    if (kindFilter.value === 'transform') return item.transform === true
    return true
  })
})

const pluginName = (meta?: PluginMeta) => {
  if (!meta) return '—'
  if (meta.name_i18n?.zh) return meta.name_i18n.zh
  return meta.name || meta.key
}

const pluginDescription = (meta?: PluginMeta) => {
  if (!meta?.description) return ''
  if (typeof meta.description === 'string') return meta.description
  return meta.description.zh || meta.description.en || ''
}

const kindList = (item: TaskPluginItem) => {
  const list: string[] = []
  if (item.task !== false) list.push('任务')
  if (item.provider) list.push('服务商')
  if (item.transform) list.push('请求处理')
  if (item.login || item.refresh) list.push('鉴权')
  return list
}

const runtimeMeta = (status?: string) => {
  switch (status) {
    case 'registered':
      return { text: '已注册', variant: 'success' as const }
    case 'compile_failed':
      return { text: '编译失败', variant: 'danger' as const }
    case 'disabled':
      return { text: '已禁用', variant: 'secondary' as const }
    case 'disabled_fallback':
      return { text: '内置回退', variant: 'secondary' as const }
    case 'not_registered':
      return { text: '未注册', variant: 'outline' as const }
    default:
      return { text: status || '—', variant: 'outline' as const }
  }
}

function sourceLabel(item: TaskPluginItem) {
  if (item.source === 'factory') return '内置'
  if (item.source === 'override_over_factory') return '覆盖内置'
  return '第三方'
}

function revokedReason(item: TaskPluginItem): string {
  const entry = findRevokedEntry(communityIndex.value, item.source_hash)
  if (!entry) return ''
  return typeof entry.reason === 'string'
    ? entry.reason
    : (entry.reason?.zh ?? entry.reason?.en ?? '市场已下架该插件')
}

async function loadRevoked() {
  const hasUploaded = plugins.value.some((item) => item.source !== 'factory' && item.source_hash)
  if (!hasUploaded) {
    communityIndex.value = undefined
    return
  }
  try {
    const res = await api.get<ApiResponse<MarketplaceSource[]>>('/api/plugin/task/marketplace/sources')
    const source = (res.data ?? []).find(
      (item) => item.index_url === 'https://www.newapi.ai/api/v1/community/index.json'
    )
    if (!source) {
      communityIndex.value = undefined
      return
    }
    const indexRes = await fetch(source.index_url, { credentials: 'omit', cache: 'no-cache' })
    if (!indexRes.ok) throw new Error(`HTTP ${indexRes.status}`)
    const index = await indexRes.json()
    communityIndex.value = {
      indexVersion: Number(index?.indexVersion ?? 0),
      name: String(index?.name ?? ''),
      plugins: Array.isArray(index?.plugins) ? index.plugins : [],
      revoked: Array.isArray(index?.revoked) ? index.revoked : [],
    }
  } catch {
    // 风险提示是附加信息，索引不可用时静默降级。
    communityIndex.value = undefined
  }
}

async function load() {
  loading.value = true
  try {
    const [listRes, optionsRes, runtimeRes] = await Promise.all([
      api.get<ApiResponse<TaskPluginItem[]>>('/api/plugin/task'),
      api.get<ApiResponse<{ key: string; value: string }[]>>('/api/option/'),
      api.get<ApiResponse<Record<string, unknown>>>('/api/plugin/task/runtime/status'),
    ])
    plugins.value = listRes.data ?? []
    const options = optionsRes.data ?? []
    enabled.value = options.find((item) => item.key === 'TaskPluginEnabled')?.value === 'true'
    runtime.value = runtimeRes.data ?? null
    await loadRevoked()
  } catch (error) {
    toastFromError(error, '加载任务插件失败')
  } finally {
    loading.value = false
  }
}

/** 后端以 success=false + data.channels/in_flight_count 表示插件仍在使用。 */
function usageFromError(error: unknown): PluginUsage | null {
  if (!(error instanceof ApiError) || !error.payload || typeof error.payload !== 'object') return null
  const data = (error.payload as { data?: unknown }).data
  if (!data || typeof data !== 'object') return null
  const candidate = data as { channels?: unknown; in_flight_count?: unknown }
  if (!Array.isArray(candidate.channels) || typeof candidate.in_flight_count !== 'number') return null
  return {
    channels: candidate.channels.filter(
      (item): item is { id: number; name: string } =>
        Boolean(item) && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'number'
    ),
    in_flight_count: candidate.in_flight_count,
  }
}

const globalDisableOpen = ref(false)
const overridePlugins = computed(() => plugins.value.filter((item) => item.source !== 'factory'))

function toggleEnabled(value: boolean) {
  if (!value) {
    globalDisableOpen.value = true
    return
  }
  void setGlobalEnabled(true)
}

async function setGlobalEnabled(value: boolean) {
  enabledLoading.value = true
  try {
    await api.put('/api/option/', { key: 'TaskPluginEnabled', value: String(value) })
    enabled.value = value
    globalDisableOpen.value = false
    toast.success(value ? '插件功能已启用' : '插件功能已关闭')
  } catch (error) {
    toastFromError(error, '设置失败')
  } finally {
    enabledLoading.value = false
  }
}

const statusConfirm = ref<{ plugin: TaskPluginItem; enabled: boolean } | null>(null)
const deleteTarget = ref<TaskPluginItem | null>(null)
const blocked = ref<{ action: 'delete' | 'disable'; plugin: TaskPluginItem; usage: PluginUsage } | null>(null)
const statusSaving = ref(false)
const deleteSaving = ref(false)
const forceSaving = ref(false)

function openStatus(item: TaskPluginItem, next: boolean) {
  statusConfirm.value = { plugin: item, enabled: next }
}

function openDelete(item: TaskPluginItem) {
  deleteTarget.value = item
}

async function confirmStatus() {
  const target = statusConfirm.value
  if (!target) return
  statusSaving.value = true
  try {
    await api.post(`/api/plugin/task/${encodeURIComponent(target.plugin.meta.key)}/status`, {
      enabled: target.enabled,
    })
    toast.success(target.enabled ? '插件已启用' : '插件已禁用')
    statusConfirm.value = null
    blocked.value = null
    await load()
  } catch (error) {
    const usage = usageFromError(error)
    if (usage && !target.enabled) {
      statusConfirm.value = null
      blocked.value = { action: 'disable', plugin: target.plugin, usage }
    } else {
      toastFromError(error, '状态切换失败')
    }
  } finally {
    statusSaving.value = false
  }
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target) return
  deleteSaving.value = true
  try {
    await api.delete(
      `/api/plugin/task/${encodeURIComponent(target.meta.key)}/versions/${encodeURIComponent(target.meta.version)}`
    )
    toast.success('活跃自定义版本已删除')
    deleteTarget.value = null
    blocked.value = null
    await load()
  } catch (error) {
    const usage = usageFromError(error)
    if (usage) {
      deleteTarget.value = null
      blocked.value = { action: 'delete', plugin: target, usage }
    } else {
      toastFromError(error, '删除失败')
    }
  } finally {
    deleteSaving.value = false
  }
}

/** 强制操作：删除时 force=true；禁用时 cascade=true + force=true。 */
async function confirmForce(cascadeOnly = false) {
  const target = blocked.value
  if (!target) return
  forceSaving.value = true
  try {
    if (target.action === 'delete') {
      await api.delete(
        `/api/plugin/task/${encodeURIComponent(target.plugin.meta.key)}/versions/${encodeURIComponent(target.plugin.meta.version)}`,
        undefined,
        { params: { force: true } }
      )
      toast.success('活跃自定义版本已强制删除')
    } else {
      await api.post(
        `/api/plugin/task/${encodeURIComponent(target.plugin.meta.key)}/status`,
        { enabled: false },
        { params: cascadeOnly ? { cascade: true } : { cascade: true, force: true } }
      )
      toast.success(cascadeOnly ? '已级联禁用渠道' : '已强制禁用插件')
    }
    blocked.value = null
    await load()
  } catch (error) {
    toastFromError(error, '强制操作失败')
  } finally {
    forceSaving.value = false
  }
}

const usageDescription = computed(() => {
  const usage = blocked.value?.usage
  if (!usage) return ''
  const channels = usage.channels.length
    ? usage.channels.map((item) => `#${item.id} ${item.name}`).join('、')
    : '无'
  return `${usage.channels.length} 个已启用渠道、${usage.in_flight_count} 个进行中任务仍在使用该插件。渠道：${channels}`
})

const detailOpen = ref(false)
const detail = ref<TaskPluginItem | null>(null)
const detailData = ref<TaskPluginDetail | null>(null)
const detailVersions = ref<PluginRecord[]>([])
const detailLoading = ref(false)
const detailTab = ref('overview')
const detailTabs = computed(() => {
  const isTask = detail.value?.task !== false
  return [
    { key: 'overview', label: '概览' },
    ...(isTask ? [{ key: 'billing', label: '计费参数' }] : []),
    { key: 'source', label: '插件源码' },
    { key: 'versions', label: '版本历史' },
    { key: 'diff', label: '源码对比' },
    ...(isTask ? [{ key: 'sandbox', label: '沙箱试运行' }] : []),
    { key: 'readme', label: '使用文档' },
    { key: 'changelog', label: '更新日志' },
  ]
})
/** 已安装插件对应的市场条目，用于 README / CHANGELOG 预览。 */
const docContext = ref<{ indexUrl: string; plugin: MarketplacePlugin } | null>(null)
const compareVersion = ref('')
const compareSource = ref('')
const compareLoading = ref(false)

/** 从已配置的市场源中找到该插件，供文档预览使用。 */
async function loadDocContext(item: TaskPluginItem) {
  docContext.value = null
  try {
    const res = await api.get<ApiResponse<MarketplaceSource[]>>('/api/plugin/task/marketplace/sources')
    const sources = res.data ?? []
    const results = await Promise.allSettled(sources.map((source) => fetchMarketplaceIndex(source.index_url)))
    for (let i = 0; i < results.length; i += 1) {
      const result = results[i]
      if (result?.status !== 'fulfilled') continue
      const plugin = result.value.plugins.find((entry) => entry.key === item.meta.key)
      if (plugin) {
        docContext.value = { indexUrl: sources[i]!.index_url, plugin }
        return
      }
    }
  } catch {
    // 文档是附加信息，市场源不可用时静默降级为空态。
  }
}

async function openDetail(item: TaskPluginItem) {
  detail.value = item
  detailData.value = null
  detailVersions.value = []
  compareVersion.value = ''
  compareSource.value = ''
  detailTab.value = 'overview'
  docContext.value = null
  detailOpen.value = true
  detailLoading.value = true
  const key = encodeURIComponent(item.meta.key)
  try {
    const [detailRes, versionsRes] = await Promise.all([
      api.get<ApiResponse<TaskPluginDetail>>(`/api/plugin/task/${key}`),
      api.get<ApiResponse<PluginRecord[]>>(`/api/plugin/task/${key}/versions`),
    ])
    detailData.value = detailRes.data ?? null
    detailVersions.value = versionsRes.data ?? []
    void loadDocContext(item)
  } catch (error) {
    toastFromError(error, '加载插件详情失败')
  } finally {
    detailLoading.value = false
  }
}

async function loadCompare(version: string) {
  compareVersion.value = version
  compareSource.value = ''
  if (!version || !detail.value) return
  compareLoading.value = true
  try {
    const res = await api.get<ApiResponse<TaskPluginDetail>>(
      `/api/plugin/task/${encodeURIComponent(detail.value.meta.key)}?version=${encodeURIComponent(version)}`
    )
    compareSource.value = res.data?.source ?? ''
  } catch (error) {
    toastFromError(error, '加载对比版本失败')
  } finally {
    compareLoading.value = false
  }
}

const routes = computed(() => detail.value?.meta?.routes ?? [])
const models = computed(() => detail.value?.meta?.models ?? [])
const usageProfiles = computed(() => detailData.value?.meta?.usageProfiles ?? [])
const groupedUsageModels = computed(() => new Set(usageProfiles.value.flatMap((profile) => profile.models)))
const defaultUsageModels = computed(() =>
  (detail.value?.meta?.models ?? []).filter((model) => !groupedUsageModels.value.has(model))
)
const showDefaultUsage = computed(() =>
  Object.keys(detailData.value?.meta?.usageSchema ?? {}).length > 0 &&
  (usageProfiles.value.length === 0 || defaultUsageModels.value.length > 0)
)

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${label}已复制`)
  } catch {
    toast.error('复制失败')
  }
}

const sandboxOpen = ref(false)
const sandboxPlugin = ref<TaskPluginItem | null>(null)
function openSandbox(item: TaskPluginItem) {
  sandboxPlugin.value = item
  sandboxOpen.value = true
}

const uploadOpen = ref(false)
const uploadSaving = ref(false)
const uploadKey = ref<string | null>(null)
const uploadForm = ref({ source: '', remark: '' })
/** 以 data URI 保存的 sidecar 图标，与源码分开上传。 */
const uploadIcon = ref('')
const uploadIconName = ref('')
const uploadIconError = ref('')
const uploadResult = ref<TaskPluginDetail | null>(null)

function openUpload(key?: string) {
  uploadKey.value = key ?? null
  uploadForm.value = { source: '', remark: '' }
  uploadIcon.value = ''
  uploadIconName.value = ''
  uploadIconError.value = ''
  uploadResult.value = null
  uploadOpen.value = true
}

async function selectUploadIcon(file: File | undefined) {
  if (!file) return
  try {
    uploadIcon.value = await encodePluginIconFile(file)
    uploadIconName.value = file.name
    uploadIconError.value = ''
  } catch (error) {
    uploadIcon.value = ''
    uploadIconName.value = ''
    uploadIconError.value =
      error instanceof PluginIconFileError && error.reason === 'too_large'
        ? '图标超过 512 KiB 限制'
        : '图标必须是 .svg 或 .png 文件'
  }
  uploadResult.value = null
}

function removeUploadIcon() {
  uploadIcon.value = ''
  uploadIconName.value = ''
  uploadIconError.value = ''
}

async function upload() {
  if (!uploadForm.value.source.trim()) {
    toast.error('请粘贴插件 JavaScript 源码')
    return
  }
  uploadSaving.value = true
  try {
    const res = await api.post<ApiResponse<TaskPluginDetail>>('/api/plugin/task', {
      source: uploadForm.value.source,
      remark: uploadForm.value.remark.trim(),
      icon: uploadIcon.value || undefined,
    })
    uploadResult.value = res.data ?? null
    toast.success(uploadResult.value?.plugin?.active === false ? '插件已保存，等待激活' : '插件已上传')
    await load()
  } catch (error) {
    toastFromError(error, '上传失败')
  } finally {
    uploadSaving.value = false
  }
}

async function activateUploaded() {
  if (!uploadResult.value) return
  uploadSaving.value = true
  try {
    await api.post(`/api/plugin/task/${encodeURIComponent(uploadResult.value.meta.key)}/activate`, {
      version: uploadResult.value.meta.version,
    })
    toast.success('插件版本已激活')
    uploadOpen.value = false
    uploadResult.value = null
    await load()
  } catch (error) {
    toastFromError(error, '激活失败')
  } finally {
    uploadSaving.value = false
  }
}

function closeUpload() {
  if (uploadSaving.value) return
  uploadOpen.value = false
  uploadResult.value = null
  removeUploadIcon()
}

const versionOpen = ref(false)
const versionLoading = ref(false)
const versionPlugin = ref<TaskPluginItem | null>(null)
const versions = ref<PluginRecord[]>([])
async function openVersions(item: TaskPluginItem) {
  versionPlugin.value = item
  versionOpen.value = true
  versionLoading.value = true
  try {
    const res = await api.get<ApiResponse<PluginRecord[]>>(
      `/api/plugin/task/${encodeURIComponent(item.meta.key)}/versions`
    )
    versions.value = res.data ?? []
  } catch (error) {
    toastFromError(error, '加载版本失败')
    versions.value = []
  } finally {
    versionLoading.value = false
  }
}

async function activateVersion(record: PluginRecord) {
  try {
    await api.post(`/api/plugin/task/${encodeURIComponent(record.key)}/activate`, {
      version: record.version,
    })
    toast.success(`已激活 v${record.version}`)
    await openVersions(versionPlugin.value!)
    await load()
  } catch (error) {
    toastFromError(error, '激活失败')
  }
}

async function deleteVersion(record: PluginRecord) {
  if (!window.confirm(`确认删除 ${record.key} v${record.version}？该操作不可恢复。`)) return
  try {
    await api.delete(
      `/api/plugin/task/${encodeURIComponent(record.key)}/versions/${encodeURIComponent(record.version)}`
    )
    toast.success('版本已删除')
    await openVersions(versionPlugin.value!)
    await load()
  } catch (error) {
    const usage = usageFromError(error)
    if (usage) {
      blocked.value = {
        action: 'delete',
        plugin: versionPlugin.value!,
        usage,
      }
      versionOpen.value = false
    } else {
      toastFromError(error, '删除失败')
    }
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="任务插件" description="管理任务插件、服务商插件与请求处理插件" :icon="PlugZap">
      <template #actions>
        <div class="flex items-center gap-2">
          <AppSwitch
            :model-value="enabled"
            :disabled="enabledLoading"
            @update:model-value="toggleEnabled"
          />
          <span class="text-xs text-muted-foreground">启用插件</span>
        </div>
        <AppButton size="sm" variant="outline" @click="load">
          <RotateCcw class="size-3.5" /> 刷新
        </AppButton>
        <AppButton v-if="tab === 'installed'" size="sm" @click="openUpload()">
          <Upload class="size-3.5" /> 上传插件
        </AppButton>
      </template>
    </PageHeader>

    <div class="card-surface p-0">
      <div class="border-b border-border px-4 pt-3">
        <AppTabs v-model="tab" :items="tabs" />
      </div>

      <div v-if="tab === 'installed'" class="p-3 sm:p-4">
        <div class="mb-3 flex flex-wrap items-center gap-3">
          <div class="w-40">
            <AppSelect v-model="kindFilter" :options="kindOptions" size="sm" />
          </div>
          <p class="text-xs text-muted-foreground">
            共 {{ filteredPlugins.length }} 个插件
            <span v-if="runtime">· 运行时世代 {{ runtime.current_generation }}</span>
          </p>
          <div class="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
            <CircleHelp class="size-3.5" />
            <span>自定义版本会覆盖同名内置插件</span>
          </div>
        </div>

        <DataTable
          :columns="columns"
          :rows="filteredPlugins"
          :loading="loading"
          row-key="meta.key"
          empty-title="暂无插件"
          min-width="1150px"
        >
          <template #cell-name="{ row }">
            <div class="flex min-w-0 items-start gap-2">
              <PluginIcon
                :plugin-key="row.meta?.key"
                :name="pluginName(row.meta)"
                :icon="row.meta?.icon"
                :has-icon="(row as TaskPluginItem).has_icon"
                :version="row.meta?.version"
                :size="24"
                class="mt-0.5"
              />
              <div class="min-w-0">
                <p class="truncate text-sm font-medium">{{ pluginName(row.meta) }}</p>
                <p class="truncate text-[11px] text-muted-foreground" :title="pluginDescription(row.meta)">
                  {{ pluginDescription(row.meta) || row.remark || '—' }}
                </p>
                <p v-if="revokedReason(row as TaskPluginItem)" class="truncate text-[11px] text-destructive" :title="revokedReason(row as TaskPluginItem)">
                  风险：{{ revokedReason(row as TaskPluginItem) }}
                </p>
              </div>
            </div>
          </template>
          <template #cell-key="{ row }">
            <button class="font-mono text-xs text-muted-foreground hover:text-primary" @click="copy(row.meta?.key || '', 'Key')">
              {{ row.meta?.key }}
            </button>
          </template>
          <template #cell-version="{ row }">
            <span class="font-mono text-xs">v{{ row.meta?.version || '—' }}</span>
          </template>
          <template #cell-kind="{ row }">
            <div class="flex flex-wrap gap-1">
              <AppBadge v-for="kind in kindList(row as TaskPluginItem)" :key="kind" variant="outline" class="text-[10px]">
                {{ kind }}
              </AppBadge>
            </div>
          </template>
          <template #cell-source="{ row }">
            <AppBadge :variant="(row as TaskPluginItem).source === 'factory' ? 'secondary' : 'info'">
              {{ sourceLabel(row as TaskPluginItem) }}
            </AppBadge>
            <p v-if="isStaleFactoryOverride(row as TaskPluginItem)" class="mt-1 text-[10px] text-warning">
              内置已更新，删除自定义版本可回退
            </p>
          </template>
          <template #cell-runtime="{ row }">
            <div class="space-y-1">
              <AppBadge :variant="runtimeMeta(row.runtime_status).variant">
                {{ runtimeMeta(row.runtime_status).text }}
              </AppBadge>
              <p v-if="row.runtime_error" class="truncate text-[10px] text-destructive" :title="row.runtime_error">
                {{ row.runtime_error }}
              </p>
            </div>
          </template>
          <template #cell-usage="{ row }">
            <span class="font-mono text-xs text-muted-foreground">
              {{ row.channel_count }} / {{ row.in_flight_count }}
            </span>
          </template>
          <template #cell-actions="{ row }">
            <div class="flex items-center justify-end gap-1">
              <AppButton variant="ghost" size="sm" @click="openDetail(row as TaskPluginItem)">详情</AppButton>
              <AppButton variant="ghost" size="sm" @click="openUpload((row as TaskPluginItem).meta.key)">上传新版本</AppButton>
              <AppButton variant="ghost" size="sm" @click="openSandbox(row as TaskPluginItem)">沙箱</AppButton>
              <AppButton
                v-if="(row as TaskPluginItem).source !== 'factory'"
                variant="ghost"
                size="sm"
                class="text-destructive"
                @click="openDelete(row as TaskPluginItem)"
              >
                删除
              </AppButton>
              <AppSwitch
                :model-value="row.enabled"
                @update:model-value="openStatus(row as TaskPluginItem, $event)"
              />
            </div>
          </template>
        </DataTable>
      </div>

      <div v-else class="space-y-6 p-4 sm:p-6">
        <PluginMarketplace @installed="load" />
        <div class="border-t border-border pt-6">
          <MarketplaceSources />
        </div>
      </div>
    </div>

    <!-- 全局停用确认 -->
    <AppDialog v-model="globalDisableOpen" title="关闭插件功能？" size="md">
      <div class="space-y-2 text-sm">
        <p>关闭后，插件任务与渠道将立即停止，未完成任务会等待超时；请求处理不受影响。</p>
        <div v-if="overridePlugins.length" class="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
          <p v-for="item in overridePlugins" :key="item.meta.key" class="text-xs text-muted-foreground">
            {{ pluginName(item.meta) }}（{{ item.meta.key }}）：{{ item.channel_count }} 个渠道，{{ item.in_flight_count }} 个进行中任务
          </p>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="globalDisableOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="enabledLoading" @click="setGlobalEnabled(false)">确认关闭</AppButton>
      </template>
    </AppDialog>

    <!-- 单个插件启停确认 -->
    <AppDialog
      :model-value="statusConfirm !== null"
      :title="statusConfirm?.enabled ? '启用插件？' : '禁用插件？'"
      size="sm"
      @update:model-value="statusConfirm = null"
    >
      <p class="text-sm text-muted-foreground">
        {{ statusConfirm?.enabled
          ? `确认启用 ${pluginName(statusConfirm?.plugin.meta)}（${statusConfirm?.plugin.meta.key}）？`
          : `禁用 ${pluginName(statusConfirm?.plugin.meta)}（${statusConfirm?.plugin.meta.key}）后，使用它的请求可能受影响。` }}
      </p>
      <template #footer>
        <AppButton variant="outline" @click="statusConfirm = null">取消</AppButton>
        <AppButton
          :variant="statusConfirm?.enabled ? 'primary' : 'destructive'"
          :loading="statusSaving"
          @click="confirmStatus"
        >
          {{ statusConfirm?.enabled ? '启用' : '禁用' }}
        </AppButton>
      </template>
    </AppDialog>

    <!-- 删除活跃自定义版本确认 -->
    <AppDialog :model-value="deleteTarget !== null" title="删除活跃自定义版本？" size="sm" @update:model-value="deleteTarget = null">
      <p class="text-sm text-muted-foreground">
        <template v-if="deleteTarget?.factory_meta">
          删除后，同名内置版本（v{{ deleteTarget.factory_meta.version }}）将自动接管。
        </template>
        <template v-else>
          删除后，使用该插件的渠道将停止工作，除非重新上传或启用其他版本。
        </template>
      </p>
      <template #footer>
        <AppButton variant="outline" @click="deleteTarget = null">取消</AppButton>
        <AppButton variant="destructive" :loading="deleteSaving" @click="confirmDelete">删除</AppButton>
      </template>
    </AppDialog>

    <!-- 强制操作 / 级联禁用渠道 -->
    <AppDialog :model-value="blocked !== null" title="插件仍在使用中" size="md" @update:model-value="blocked = null">
      <p class="text-sm">{{ usageDescription }}</p>
      <template #footer>
        <AppButton variant="outline" :disabled="forceSaving" @click="blocked = null">取消</AppButton>
        <AppButton
          v-if="blocked?.action === 'disable' && blocked.usage.channels.length"
          variant="outline"
          :loading="forceSaving"
          @click="confirmForce(true)"
        >
          级联禁用渠道
        </AppButton>
        <AppButton variant="destructive" :loading="forceSaving" @click="confirmForce(false)">强制操作</AppButton>
      </template>
    </AppDialog>

    <!-- 插件详情 Tabs -->
    <AppDialog v-model="detailOpen" title="插件详情" size="lg">
      <template v-if="detail">
        <div class="space-y-4">
          <div class="flex items-center gap-2">
            <PluginIcon
              :plugin-key="detail.meta.key"
              :name="pluginName(detailData?.meta ?? detail.meta)"
              :icon="(detailData?.meta ?? detail.meta)?.icon"
              :has-icon="detailData?.has_icon ?? detail.has_icon"
              :size="28"
            />
            <h3 class="text-base font-semibold">{{ pluginName(detailData?.meta ?? detail.meta) }}</h3>
            <AppBadge variant="outline">v{{ (detailData?.meta ?? detail.meta)?.version }}</AppBadge>
            <AppBadge v-if="revokedReason(detail)" variant="danger">风险：{{ revokedReason(detail) }}</AppBadge>
          </div>
          <p class="text-xs text-muted-foreground">{{ pluginDescription(detailData?.meta ?? detail.meta) }}</p>

          <AppTabs v-model="detailTab" :items="detailTabs" />

          <div v-if="detailLoading" class="py-8 text-center text-xs text-muted-foreground">加载中…</div>

          <template v-else>
            <!-- 概览 -->
            <div v-if="detailTab === 'overview'" class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <p class="text-[11px] text-muted-foreground">Key</p>
                <button class="font-mono text-xs hover:text-primary" @click="copy(detail.meta?.key || '', 'Key')">
                  {{ detail.meta?.key }}
                </button>
              </div>
              <div>
                <p class="text-[11px] text-muted-foreground">作者</p>
                <p class="text-xs">{{ detail.meta?.author?.name || '—' }}</p>
              </div>
              <div>
                <p class="text-[11px] text-muted-foreground">来源</p>
                <p class="text-xs">{{ sourceLabel(detail) }}</p>
              </div>
              <div>
                <p class="text-[11px] text-muted-foreground">抓取模式</p>
                <p class="text-xs">{{ detail.meta?.fetchMode || '—' }}</p>
              </div>
              <div>
                <p class="text-[11px] text-muted-foreground">渠道 / 任务</p>
                <p class="text-xs">{{ detail.channel_count }} / {{ detail.in_flight_count }}</p>
              </div>
              <div v-if="detail.meta?.website">
                <p class="text-[11px] text-muted-foreground">网站</p>
                <a :href="detail.meta.website" target="_blank" rel="noopener noreferrer" class="text-xs text-primary hover:underline">打开</a>
              </div>
            </div>

            <div v-if="detailTab === 'overview' && detail.remark" class="space-y-1.5">
              <p class="text-xs font-medium">备注</p>
              <pre class="rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{{ detail.remark }}</pre>
            </div>
            <div v-if="detailTab === 'overview' && models.length" class="space-y-1.5">
              <p class="text-xs font-medium">支持模型（{{ models.length }}）</p>
              <div class="flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded-lg bg-muted p-2">
                <AppBadge v-for="model in models.slice(0, 60)" :key="model" variant="outline" class="font-mono text-[10px]">
                  {{ model }}
                </AppBadge>
              </div>
            </div>
            <div v-if="detailTab === 'overview' && routes.length" class="space-y-1.5">
              <p class="text-xs font-medium">声明路由</p>
              <div class="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-muted p-2">
                <p v-for="(route, index) in routes" :key="index" class="font-mono text-[11px]">
                  <span class="text-primary">{{ route.method }}</span> {{ route.path }}
                  <span class="text-muted-foreground">[{{ route.type }}]</span>
                </p>
              </div>
            </div>
            <div v-if="detailTab === 'overview' && detail.skipped_routes?.length" class="space-y-1.5">
              <p class="text-xs font-medium text-warning">未启用路由</p>
              <p v-for="route in detail.skipped_routes" :key="route" class="font-mono text-[11px] text-muted-foreground">
                {{ route }}
              </p>
            </div>

            <!-- 计费参数 -->
            <div v-else-if="detailTab === 'billing'" class="space-y-4">
              <template v-if="showDefaultUsage">
                <div class="space-y-2">
                  <p class="text-xs font-medium">默认计费参数</p>
                  <div v-if="usageProfiles.length && defaultUsageModels.length" class="flex flex-wrap gap-1">
                    <AppBadge v-for="model in defaultUsageModels.slice(0, 40)" :key="model" variant="outline" class="font-mono text-[10px]">
                      {{ model }}
                    </AppBadge>
                  </div>
                  <UsageSchemaTable :schema="detailData?.meta?.usageSchema ?? {}" />
                </div>
              </template>
              <div v-for="(profile, index) in usageProfiles" :key="index" class="space-y-2">
                <p class="text-xs font-medium">模型分组 {{ index + 1 }}</p>
                <div v-if="profile.models.length" class="flex flex-wrap gap-1">
                  <AppBadge v-for="model in profile.models.slice(0, 40)" :key="model" variant="outline" class="font-mono text-[10px]">
                    {{ model }}
                  </AppBadge>
                </div>
                <UsageSchemaTable :schema="profile.schema" :examples="profile.examples" />
              </div>
              <p v-if="!showDefaultUsage && !usageProfiles.length" class="py-8 text-center text-xs text-muted-foreground">
                该插件未声明计费参数
              </p>
              <div v-if="detailData?.pricing_issues?.length" class="rounded-lg bg-warning/10 p-3 text-xs text-warning">
                激活后可能存在无法计费的模型：{{ detailData.pricing_issues.length }} 项
              </div>
            </div>

            <!-- 源码 -->
            <div v-else-if="detailTab === 'source'">
              <pre v-if="detailData?.source" class="max-h-96 overflow-auto rounded-lg bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">{{ detailData.source }}</pre>
              <p v-else class="py-8 text-center text-xs text-muted-foreground">暂无源码</p>
            </div>

            <!-- 版本历史 -->
            <div v-else-if="detailTab === 'versions'" class="space-y-2">
              <div
                v-for="record in detailVersions"
                :key="record.id"
                class="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-medium">v{{ record.version }}</p>
                  <p class="text-[11px] text-muted-foreground">
                    {{ formatDateTime(record.created_at) }} · {{ record.source }}
                    <span v-if="record.remark"> · {{ record.remark }}</span>
                  </p>
                </div>
                <AppBadge v-if="record.active" variant="success">生效中</AppBadge>
                <AppBadge v-else-if="record.enabled" variant="info">已启用</AppBadge>
                <AppBadge v-else variant="secondary">已禁用</AppBadge>
                <AppButton v-if="!record.active" size="sm" variant="outline" @click="activateVersion(record)">
                  激活 / 回滚
                </AppButton>
                <AppButton variant="ghost" size="icon" title="删除" @click="deleteVersion(record)">
                  <Trash2 class="size-3.5 text-destructive" />
                </AppButton>
              </div>
              <p v-if="!detailVersions.length" class="py-8 text-center text-xs text-muted-foreground">暂无版本历史</p>
            </div>

            <!-- 源码对比 -->
            <div v-else-if="detailTab === 'diff'" class="space-y-3">
              <AppSelect
                :model-value="compareVersion"
                :options="detailVersions.filter((v) => v.version !== detail?.meta?.version).map((v) => ({ label: `v${v.version}`, value: v.version }))"
                placeholder="选择要对比的版本"
                size="sm"
                @update:model-value="loadCompare(String($event))"
              />
              <p v-if="compareLoading" class="py-8 text-center text-xs text-muted-foreground">加载中…</p>
              <SourceDiff
                v-else-if="compareVersion"
                :before="compareSource"
                :after="detailData?.source ?? ''"
                label="与当前版本的源码差异（逐行 / 逐字符 LCS）"
                empty-text="两个版本的源码完全相同"
              />
              <p v-else class="py-8 text-center text-xs text-muted-foreground">选择版本后显示与当前版本的差异（逐行 / 逐字符）</p>
            </div>

            <!-- 沙箱 -->
            <div v-else-if="detailTab === 'sandbox'">
              <PluginSandbox :plugin-key="detail.meta.key" :hooks="detailData?.transform_hooks ?? detail.transform_hooks" />
            </div>

            <!-- 使用文档 / 更新日志 -->
            <div v-else-if="detailTab === 'readme' || detailTab === 'changelog'">
              <PluginDocumentPreview
                v-if="docContext"
                :index-url="docContext.indexUrl"
                :plugin="docContext.plugin"
                :version="detailData?.meta?.version ?? detail.meta.version"
                :kind="detailTab === 'readme' ? 'README' : 'CHANGELOG'"
              />
              <p v-else class="py-8 text-center text-xs text-muted-foreground">
                该插件未关联市场来源，暂无{{ detailTab === 'readme' ? '使用文档' : '更新日志' }}
              </p>
            </div>
          </template>
        </div>
      </template>
    </AppDialog>

    <!-- 独立沙箱试运行 -->
    <AppDialog v-model="sandboxOpen" title="插件沙箱" :description="`试运行 ${sandboxPlugin?.meta?.name || ''} 的钩子`" size="lg">
      <PluginSandbox
        v-if="sandboxPlugin"
        :plugin-key="sandboxPlugin.meta.key"
        :hooks="sandboxPlugin.transform_hooks"
      />
      <template #footer>
        <AppButton variant="outline" @click="sandboxOpen = false">关闭</AppButton>
      </template>
    </AppDialog>

    <!-- 上传插件 / 新版本 -->
    <AppDialog
      v-model="uploadOpen"
      :title="uploadKey ? '上传插件新版本' : '上传插件'"
      :description="uploadKey ? `插件 Key：${uploadKey}` : '粘贴插件 JavaScript 源码以安装或覆盖同名插件'"
      size="lg"
    >
      <div v-if="uploadResult" class="space-y-3">
        <div class="rounded-lg border border-border bg-muted/30 p-3 text-sm">
          <p class="font-medium">{{ pluginName(uploadResult.meta) }}</p>
          <p class="text-xs text-muted-foreground">v{{ uploadResult.meta?.version }} · {{ uploadResult.meta?.key }}</p>
        </div>
        <p class="text-xs text-muted-foreground">
          {{ uploadResult.plugin?.active === false
            ? '该版本已保存但未激活。激活后将替换当前版本，也可稍后在版本历史中激活。'
            : '插件版本已生效。' }}
        </p>
        <div v-if="uploadResult.pricing_issues?.length" class="rounded-lg bg-warning/10 p-3 text-xs text-warning">
          有 {{ uploadResult.pricing_issues.length }} 项计费参数问题需要处理。
        </div>
      </div>
      <div v-else class="space-y-4">
        <div class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          第三方插件风险：插件可读取渠道密钥并修改上游请求，请检查源码后再激活。
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">插件源码</label>
          <AppTextarea
            v-model="uploadForm.source"
            :rows="12"
            placeholder="将插件 JavaScript 源码粘贴到此处..."
            class="font-mono text-xs"
          />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">备注</label>
          <AppInput v-model="uploadForm.remark" placeholder="可选" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">图标（sidecar，可选）</label>
          <div class="flex flex-wrap items-center gap-2">
            <PluginIcon v-if="uploadIcon" plugin-key="upload" :icon-src="uploadIcon" :size="32" />
            <input
              type="file"
              accept=".svg,.png,image/svg+xml,image/png"
              class="min-w-0 flex-1 text-xs text-muted-foreground file:mr-2 file:rounded-lg file:border file:border-border file:bg-muted file:px-2 file:py-1 file:text-xs"
              @change="selectUploadIcon(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''"
            />
            <AppButton v-if="uploadIcon" variant="ghost" size="sm" @click="removeUploadIcon">移除</AppButton>
          </div>
          <p class="text-[11px] text-muted-foreground">
            {{ uploadIconName || '可选 SVG 或 PNG 图标，不超过 512 KiB；字节与源码分开保存。' }}
          </p>
          <p v-if="uploadIconError" class="text-[11px] text-destructive">{{ uploadIconError }}</p>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" :disabled="uploadSaving" @click="closeUpload">
          {{ uploadResult ? '关闭' : '取消' }}
        </AppButton>
        <AppButton v-if="uploadResult?.plugin?.active === false" :loading="uploadSaving" @click="activateUploaded">
          立即激活
        </AppButton>
        <AppButton v-else-if="!uploadResult" :loading="uploadSaving" @click="upload">上传</AppButton>
      </template>
    </AppDialog>

    <!-- 版本管理 -->
    <AppDialog v-model="versionOpen" title="插件版本" size="lg">
      <div v-if="versionLoading" class="py-8 text-center text-xs text-muted-foreground">加载中...</div>
      <div v-else-if="versions.length" class="space-y-2">
        <div
          v-for="record in versions"
          :key="record.id"
          class="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2"
        >
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">v{{ record.version }}</p>
            <p class="text-[11px] text-muted-foreground">
              {{ formatDateTime(record.created_at) }} · {{ record.source }}
              <span v-if="record.remark"> · {{ record.remark }}</span>
            </p>
          </div>
          <AppBadge v-if="record.active" variant="success">生效中</AppBadge>
          <AppBadge v-else-if="record.enabled" variant="info">已启用</AppBadge>
          <AppBadge v-else variant="secondary">已禁用</AppBadge>
          <AppButton v-if="!record.active" size="sm" variant="outline" @click="activateVersion(record)">
            激活
          </AppButton>
          <AppButton variant="ghost" size="icon" title="删除" @click="deleteVersion(record)">
            <Trash2 class="size-3.5 text-destructive" />
          </AppButton>
        </div>
      </div>
      <p v-else class="py-8 text-center text-xs text-muted-foreground">
        该插件暂无自定义版本（当前使用内置版本）
      </p>
    </AppDialog>
  </div>
</template>
