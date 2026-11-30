<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-vue-next'

import ChatPresetMenu from '@/components/keys/ChatPresetMenu.vue'
import TokenDrawer from '@/components/keys/TokenDrawer.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppDropdown from '@/components/ui/AppDropdown.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { fetchActiveChatKey } from '@/lib/active-chat-key'
import { buildQuotaConfig, type ApiKeyRecord } from '@/lib/api-key-form'
import { sendToFluent } from '@/lib/fluent-send'
import {
  chatLinkRequiresApiKey,
  parseChatConfig,
  resolveChatUrl,
  type ChatPreset,
} from '@/lib/chat-links'
import { formatDateTime, formatExpiry, formatQuota, formatRelative, maskKey } from '@/lib/format'
import { copyText } from '@/lib/utils'
import { toast, toastFromError } from '@/lib/toast'
import { useSystemStore } from '@/stores/system'

const system = useSystemStore()
const router = useRouter()

type TokenRow = ApiKeyRecord

const rows = ref<TokenRow[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const keyword = ref('')
const tokenQuery = ref('')
const statusFilter = ref('')
const sortKey = ref('')
const sortOrder = ref<'asc' | 'desc'>('asc')

const groups = ref<string[]>([])
const models = ref<string[]>([])
const autoGroups = ref<string[]>([])
const maxAutoGroups = ref(5)
const defaultUseAutoGroup = ref(false)

const launchingPresetId = ref<string | null>(null)

const selected = ref<Set<number>>(new Set())
const revealed = ref<Set<number>>(new Set())
const resolvedKeys = ref<Record<number, string>>({})
const pendingKeys = ref<Partial<Record<number, Promise<string | null>>>>({})

const drawerOpen = ref(false)
const editing = ref<TokenRow | null>(null)

const deleteOpen = ref(false)
const deleting = ref<TokenRow | null>(null)
const batchDeleteOpen = ref(false)
const removing = ref(false)

const ccOpen = ref(false)
const ccRow = ref<TokenRow | null>(null)
const ccApp = ref('claude')
const ccName = ref('')
const ccModels = ref<Record<string, string>>({})

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '已启用', value: '1' },
  { label: '已禁用', value: '2' },
  { label: '已过期', value: '3' },
  { label: '已耗尽', value: '4' },
]

const ccAppOptions = [
  { label: 'Claude Code', value: 'claude' },
  { label: 'Codex', value: 'codex' },
  { label: 'Gemini', value: 'gemini' },
]

const ccModelFields = computed<{ key: string; label: string; required?: boolean }[]>(() => {
  if (ccApp.value === 'claude') {
    return [
      { key: 'model', label: '主模型', required: true },
      { key: 'haikuModel', label: 'Haiku 模型' },
      { key: 'sonnetModel', label: 'Sonnet 模型' },
      { key: 'opusModel', label: 'Opus 模型' },
    ]
  }
  return [{ key: 'model', label: '主模型', required: true }]
})

const sortableColumns = ['name', 'status', 'remain_quota', 'group', 'activity_time', 'expired_time']

const columns: Column[] = [
  { key: 'select', label: '', width: '40px' },
  { key: 'name', label: '名称', width: '150px' },
  { key: 'key', label: '密钥', width: '190px', hideOnMobile: true },
  { key: 'group', label: '分组', width: '110px', hideOnMobile: true },
  { key: 'model_limits', label: '模型', width: '110px', hideOnMobile: true },
  { key: 'allow_ips', label: 'IP 限制', width: '110px', hideOnMobile: true },
  { key: 'remain_quota', label: '剩余额度', align: 'right', width: '120px' },
  { key: 'activity_time', label: '活动时间', width: '150px', hideOnMobile: true },
  { key: 'expired_time', label: '过期时间', width: '150px', hideOnMobile: true },
  { key: 'status', label: '状态', align: 'center', width: '85px' },
  { key: 'actions', label: '操作', align: 'right', width: '130px', sticky: true },
]

const quotaConfig = computed(() => buildQuotaConfig(system.status))

function statusRecord(): Record<string, unknown> | null {
  return system.status as unknown as Record<string, unknown> | null
}

const configuredServerAddress = computed(() => {
  const status = statusRecord()
  const configured = status?.server_address ?? status?.serverAddress
  return typeof configured === 'string' && configured.trim() ? configured.trim() : ''
})

const serverAddress = computed(() => configuredServerAddress.value || window.location.origin)

interface ApiAddress {
  route: string
  url: string
  description: string
}

const apiAddresses = computed<ApiAddress[]>(() => {
  const status = statusRecord()
  if (!status || status.api_info_enabled === false) return [fallbackAddress()]
  let raw = status.api_info
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = undefined
    }
  }
  const items = Array.isArray(raw) ? raw : []
  const list = items
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const item = entry as Record<string, unknown>
      const url = typeof item.url === 'string' ? item.url.trim() : ''
      if (!url) return null
      return {
        route: typeof item.route === 'string' && item.route.trim() ? item.route : url,
        url,
        description: typeof item.description === 'string' ? item.description : '',
      }
    })
    .filter((item): item is ApiAddress => item !== null)
  return list.length ? list : [fallbackAddress()]
})

function fallbackAddress(): ApiAddress {
  return {
    route: configuredServerAddress.value ? '默认 API 地址' : '当前域名',
    url: serverAddress.value,
    description: '',
  }
}

function storedChats(): unknown {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.localStorage.getItem('status')
    if (!raw) return undefined
    const parsed = JSON.parse(raw)
    return parsed?.chats ?? parsed?.Chats
  } catch {
    return undefined
  }
}

const chatPresets = computed<ChatPreset[]>(() => {
  const status = statusRecord()
  const raw = status?.Chats ?? status?.chats ?? storedChats()
  // 密钥行菜单：fluent 预设同样展示，点击后发送给 FluentRead。
  return parseChatConfig(raw as never)
})

const sortedRows = computed(() => {
  if (!sortKey.value) return rows.value
  const key = sortKey.value
  const factor = sortOrder.value === 'asc' ? 1 : -1
  const valueOf = (row: TokenRow): string | number => {
    if (key === 'status') return statusOf(row)
    if (key === 'activity_time') return row.created_time ?? 0
    const value = (row as unknown as Record<string, unknown>)[key]
    return typeof value === 'number' ? value : String(value ?? '')
  }
  return [...rows.value].sort((a, b) => {
    const left = valueOf(a)
    const right = valueOf(b)
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor
    return String(left).localeCompare(String(right)) * factor
  })
})

const drawerTitle = computed(() => (editing.value ? '编辑 API 密钥' : '新建 API 密钥'))
const selectedCount = computed(() => selected.value.size)
const allSelected = computed(() => rows.value.length > 0 && rows.value.every((row) => selected.value.has(row.id)))

function statusOf(row: TokenRow) {
  if (row.expired_time > 0 && row.expired_time * 1000 < Date.now()) return 3
  return row.status
}

function statusBadge(status: number) {
  if (status === 1) return { text: '已启用', variant: 'success' as const }
  if (status === 2) return { text: '已禁用', variant: 'secondary' as const }
  if (status === 3) return { text: '已过期', variant: 'warning' as const }
  return { text: '已耗尽', variant: 'danger' as const }
}

async function load() {
  loading.value = true
  try {
    const hasSearch = !!(keyword.value.trim() || tokenQuery.value.trim())
    const params = hasSearch
      ? {
          keyword: keyword.value.trim() || undefined,
          token: tokenQuery.value.trim() || undefined,
          p: page.value,
          size: pageSize.value,
        }
      : { p: page.value, size: pageSize.value }

    const res = hasSearch
      ? await api.get<{ success: boolean; data?: TokenRow[] | { items: TokenRow[]; total: number } }>(
          '/api/token/search',
          params
        )
      : await api.get<{ success: boolean; data?: TokenRow[] | { items: TokenRow[]; total: number } }>(
          '/api/token/',
          params
        )

    const payload = res.data
    let list: TokenRow[] = []
    if (Array.isArray(payload)) {
      list = payload
      total.value = payload.length
    } else {
      list = payload?.items ?? []
      total.value = payload?.total ?? list.length
    }
    rows.value = statusFilter.value ? list.filter((row) => String(statusOf(row)) === statusFilter.value) : list
    selected.value = new Set()
    revealed.value = new Set()
  } catch (error) {
    toastFromError(error, '加载密钥失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  try {
    const [groupsRes, modelsRes, autoRes] = await Promise.all([
      api.get<{ success: boolean; data?: Record<string, unknown> | string[] }>('/api/user/self/groups'),
      api.get<{ success: boolean; data?: string[] }>('/api/user/models'),
      api.get<{ success: boolean; data?: { groups?: string[]; max_count?: number } }>('/api/token/auto-groups'),
    ])

    const rawGroups = groupsRes.data
    groups.value = Array.isArray(rawGroups)
      ? rawGroups
      : Object.keys(rawGroups ?? {}).filter((key) => key !== 'auto')

    models.value = modelsRes.data ?? []
    autoGroups.value = autoRes.data?.groups ?? []
    maxAutoGroups.value = autoRes.data?.max_count ?? 5
    defaultUseAutoGroup.value = system.status?.default_use_auto_group === true
  } catch {
    // 选项加载失败时保留默认值
  }
}

let searchTimer: number | undefined
function scheduleSearch() {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 500)
}
watch([keyword, tokenQuery], scheduleSearch)

function resetFilters() {
  keyword.value = ''
  tokenQuery.value = ''
  statusFilter.value = ''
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

function changeSort(key: string) {
  if (sortKey.value === key) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else {
    sortKey.value = key
    sortOrder.value = 'asc'
  }
}

function toggleSelect(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function toggleSelectAll() {
  selected.value = allSelected.value ? new Set() : new Set(rows.value.map((row) => row.id))
}

function openCreate() {
  editing.value = null
  drawerOpen.value = true
}

function openEdit(row: TokenRow) {
  editing.value = row
  drawerOpen.value = true
}

function onSaved() {
  void load()
}

async function toggleStatus(row: TokenRow, next?: number) {
  const status = next ?? (statusOf(row) === 1 ? 2 : 1)
  try {
    await api.put('/api/token/?status_only=true', { id: row.id, status })
    row.status = status
    toast.success(status === 1 ? '已启用密钥' : '已禁用密钥')
  } catch (error) {
    toastFromError(error, '状态切换失败')
  }
}

async function resolveKey(id: number): Promise<string | null> {
  if (resolvedKeys.value[id]) return resolvedKeys.value[id]
  if (pendingKeys.value[id]) return pendingKeys.value[id]
  const pending = (async () => {
    try {
      const res = await api.post<{ success: boolean; data?: { key: string } }>(`/api/token/${id}/key`)
      const key = res.data?.key
      if (!key) throw new Error('无法获取密钥明文')
      const fullKey = key.startsWith('sk-') ? key : `sk-${key}`
      resolvedKeys.value[id] = fullKey
      return fullKey
    } catch (error) {
      toastFromError(error, '获取密钥失败')
      return null
    } finally {
      delete pendingKeys.value[id]
    }
  })()
  pendingKeys.value[id] = pending
  return pending
}

function displayKey(row: TokenRow): string {
  return resolvedKeys.value[row.id] ?? maskKey(row.key)
}

async function revealKey(row: TokenRow) {
  if (revealed.value.has(row.id)) {
    revealed.value = new Set([...revealed.value].filter((id) => id !== row.id))
    return
  }
  const key = await resolveKey(row.id)
  if (key) revealed.value = new Set([...revealed.value, row.id])
}

async function copyKey(row: TokenRow) {
  const key = await resolveKey(row.id)
  if (!key) return
  if (await copyText(key)) toast.success('密钥已复制到剪贴板')
  else toast.error('复制失败')
}

async function copyConnectionInfo(row: TokenRow) {
  const key = await resolveKey(row.id)
  if (!key) return
  const info = JSON.stringify({ _type: 'newapi_channel_conn', key, url: serverAddress.value })
  if (await copyText(info)) toast.success('连接信息已复制')
  else toast.error('复制失败')
}

async function copyAddress(url: string) {
  if (await copyText(url)) toast.success('API 地址已复制')
  else toast.error('复制失败')
}

async function openChatPreset(preset: ChatPreset) {
  if (launchingPresetId.value) {
    toast.info('正在准备聊天链接，请稍后再试。')
    return
  }
  if (preset.type === 'web') {
    router.push(`/chat/${preset.id}`)
    return
  }
  launchingPresetId.value = preset.id
  try {
    const needsKey = preset.type === 'fluent' || chatLinkRequiresApiKey(preset.url)
    const apiKey = needsKey ? await fetchActiveChatKey() : undefined

    if (preset.type === 'fluent') {
      if (sendToFluent(apiKey || '', serverAddress.value)) {
        toast.success('已将 API 密钥发送至 FluentRead')
      } else {
        toast.info('未检测到 FluentRead 扩展，请确认已安装并启用')
      }
      return
    }

    const url = resolveChatUrl(preset.url, apiKey, serverAddress.value)
    if (!url) throw new Error('聊天链接无效')
    window.open(url, '_blank', 'noopener')
  } catch (error) {
    toastFromError(error, '准备聊天链接失败')
  } finally {
    launchingPresetId.value = null
  }
}

function openCcSwitch(row: TokenRow) {
  ccRow.value = row
  ccName.value = row.name
  ccApp.value = 'claude'
  ccModels.value = {}
  ccOpen.value = true
  void resolveKey(row.id)
}

function onCcAppChange(value: string | number) {
  ccApp.value = String(value)
  ccModels.value = {}
}

const ccUrl = computed(() => {
  if (!ccRow.value) return ''
  const key = resolvedKeys.value[ccRow.value.id] || `sk-${ccRow.value.key || ''}`
  const endpoint = ccApp.value === 'codex' ? `${serverAddress.value}/v1` : serverAddress.value
  const params = new URLSearchParams()
  params.set('resource', 'provider')
  params.set('app', ccApp.value)
  params.set('name', ccName.value)
  params.set('endpoint', endpoint)
  params.set('apiKey', key)
  for (const [field, value] of Object.entries(ccModels.value)) {
    if (value.trim()) params.set(field, value.trim())
  }
  params.set('homepage', serverAddress.value)
  params.set('enabled', 'true')
  return `ccswitch://v1/import?${params.toString()}`
})

async function prepareCcSwitch() {
  if (!ccRow.value) return
  await resolveKey(ccRow.value.id)
}

async function copyCcUrl() {
  if (await copyText(ccUrl.value)) toast.success('CC Switch 导入链接已复制')
  else toast.error('复制失败')
}

async function prepareAndCopyCc() {
  await prepareCcSwitch()
  await copyCcUrl()
}

async function openCcDirect() {
  if (!ccModels.value.model) {
    toast.warning('请选择主模型')
    return
  }
  await prepareCcSwitch()
  window.open(ccUrl.value, '_blank', 'noopener')
  ccOpen.value = false
}

async function copySelected() {
  const ids = [...selected.value]
  if (!ids.length) return
  try {
    const res = await api.post<{ success: boolean; data?: { keys: Record<number, string> } }>(
      '/api/token/batch/keys',
      { ids }
    )
    const keys = res.data?.keys ?? {}
    const lines = rows.value
      .filter((row) => keys[row.id])
      .map((row) => `${row.name}\t${keys[row.id].startsWith('sk-') ? keys[row.id] : `sk-${keys[row.id]}`}`)
    if (await copyText(lines.join('\n'))) toast.success(`已复制 ${lines.length} 个密钥`)
    else toast.error('复制失败')
  } catch (error) {
    toastFromError(error, '批量复制失败')
  }
}

function confirmDelete(row: TokenRow) {
  deleting.value = row
  deleteOpen.value = true
}

async function remove() {
  if (!deleting.value) return
  removing.value = true
  try {
    await api.delete(`/api/token/${deleting.value.id}/`)
    toast.success('密钥已删除')
    deleteOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '删除失败')
  } finally {
    removing.value = false
  }
}

async function batchRemove() {
  removing.value = true
  try {
    await api.post('/api/token/batch', { ids: [...selected.value] })
    toast.success('密钥已批量删除')
    batchDeleteOpen.value = false
    selected.value = new Set()
    await load()
  } catch (error) {
    toastFromError(error, '批量删除失败')
  } finally {
    removing.value = false
  }
}

onMounted(() => {
  void load()
  void loadOptions()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="API 密钥" description="为应用签发访问凭证，控制额度、模型与有效期" :icon="KeyRound">
      <template #actions>
        <AppDropdown width="380px">
          <template #trigger>
            <AppButton size="sm" variant="outline">
              <Globe class="size-3.5" /> API Addresses
              <ChevronDown class="size-3.5" />
            </AppButton>
          </template>
          <template #content>
            <p class="px-2 py-1.5 text-xs font-medium">API Addresses</p>
            <div class="max-h-72 overflow-y-auto">
              <div
                v-for="address in apiAddresses"
                :key="address.url"
                class="flex items-start gap-2 rounded-md px-2 py-2 hover:bg-accent"
              >
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-medium">{{ address.route }}</p>
                  <code class="block break-all font-mono text-[11px] text-muted-foreground">
                    {{ address.url }}
                  </code>
                  <p v-if="address.description" class="mt-0.5 text-[11px] text-muted-foreground">
                    {{ address.description }}
                  </p>
                </div>
                <AppButton
                  variant="ghost"
                  size="icon"
                  title="复制 API 地址"
                  @click="copyAddress(address.url)"
                >
                  <Copy class="size-3.5" />
                </AppButton>
              </div>
            </div>
          </template>
        </AppDropdown>
        <AppButton size="sm" variant="outline" @click="load">刷新</AppButton>
        <AppButton size="sm" @click="openCreate">
          <Plus class="size-3.5" /> 新建密钥
        </AppButton>
      </template>
    </PageHeader>

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div class="relative w-full sm:w-48">
          <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="keyword" size="sm" class="pl-8" placeholder="搜索名称" />
        </div>
        <div class="relative w-full sm:w-48">
          <KeyRound class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="tokenQuery" size="sm" class="pl-8" placeholder="按密钥精确搜索" />
        </div>
        <AppSelect v-model="statusFilter" :options="statusOptions" size="sm" class="w-28" />
        <AppButton size="sm" variant="ghost" @click="resetFilters">重置</AppButton>
        <p class="ml-auto text-xs text-muted-foreground">共 {{ total }} 个</p>
      </div>

      <div v-if="selectedCount" class="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-4 py-2">
        <p class="text-xs font-medium">已选择 {{ selectedCount }} 项</p>
        <AppButton size="sm" variant="outline" @click="copySelected">
          <Copy class="size-3.5" /> 批量复制
        </AppButton>
        <AppButton size="sm" variant="destructive" @click="batchDeleteOpen = true">
          <Trash2 class="size-3.5" /> 批量删除
        </AppButton>
        <AppButton size="sm" variant="ghost" @click="selected = new Set()">取消选择</AppButton>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="sortedRows"
          :loading="loading"
          :sortable="sortableColumns"
          :sort-key="sortKey"
          :sort-order="sortOrder"
          empty-title="还没有 API 密钥"
          min-width="1040px"
          @sort="changeSort"
        >
          <template #cell-select="{ row }">
            <input
              type="checkbox"
              class="size-3.5 accent-primary"
              :checked="selected.has((row as TokenRow).id)"
              @change="toggleSelect((row as TokenRow).id)"
            />
          </template>

          <template #cell-name="{ row }">
            <div class="flex items-center gap-2">
              <div class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
                <KeyRound class="size-3.5 text-muted-foreground" />
              </div>
              <div class="min-w-0">
                <p class="truncate text-sm font-medium">{{ (row as TokenRow).name }}</p>
                <p class="truncate text-[11px] text-muted-foreground">#{{ (row as TokenRow).id }}</p>
              </div>
            </div>
          </template>

          <template #cell-key="{ row }">
            <div class="flex items-center gap-1">
              <code class="max-w-[150px] truncate font-mono text-[11px] text-muted-foreground">
                {{ displayKey(row as TokenRow) }}
              </code>
              <AppButton variant="ghost" size="icon" title="显示 / 隐藏密钥" @click="revealKey(row as TokenRow)">
                <Eye class="size-3.5" />
              </AppButton>
            </div>
          </template>

          <template #cell-group="{ row }">
            <AppBadge variant="outline">{{ (row as TokenRow).group || 'default' }}</AppBadge>
          </template>

          <template #cell-model_limits="{ row }">
            <span
              class="text-xs"
              :class="(row as TokenRow).model_limits_enabled && (row as TokenRow).model_limits ? '' : 'text-muted-foreground'"
              :title="(row as TokenRow).model_limits || ''"
            >
              {{
                (row as TokenRow).model_limits_enabled && (row as TokenRow).model_limits
                  ? `${(row as TokenRow).model_limits!.split(',').filter(Boolean).length} 个模型`
                  : '无限制'
              }}
            </span>
          </template>

          <template #cell-allow_ips="{ row }">
            <span
              class="text-xs"
              :class="(row as TokenRow).allow_ips ? '' : 'text-muted-foreground'"
              :title="(row as TokenRow).allow_ips || ''"
            >
              {{
                (row as TokenRow).allow_ips
                  ? `${(row as TokenRow).allow_ips!.split('\n').map((ip) => ip.trim()).filter(Boolean).length} 个 IP`
                  : '无限制'
              }}
            </span>
          </template>

          <template #cell-remain_quota="{ row }">
            <span class="tabular-nums">
              {{ (row as TokenRow).unlimited_quota ? '无限' : formatQuota((row as TokenRow).remain_quota) }}
            </span>
          </template>

          <template #cell-activity_time="{ row }">
            <div class="whitespace-nowrap text-[11px] leading-tight">
              <p class="text-muted-foreground" :title="formatDateTime((row as TokenRow).created_time)">
                创建 {{ formatRelative((row as TokenRow).created_time) }}
              </p>
              <p
                v-if="(row as TokenRow).accessed_time"
                :class="(row as TokenRow).accessed_time! * 1000 < Date.now() - 90 * 86400 * 1000 ? 'text-warning' : ''"
                :title="formatDateTime((row as TokenRow).accessed_time)"
              >
                使用 {{ formatRelative((row as TokenRow).accessed_time) }}
              </p>
              <p v-else class="text-muted-foreground">未使用</p>
            </div>
          </template>

          <template #cell-expired_time="{ row }">
            <span class="whitespace-nowrap text-xs" :class="statusOf(row as TokenRow) === 3 && 'text-destructive'">
              {{ formatExpiry((row as TokenRow).expired_time) }}
            </span>
          </template>

          <template #cell-status="{ row }">
            <AppBadge :variant="statusBadge(statusOf(row as TokenRow)).variant" dot>
              {{ statusBadge(statusOf(row as TokenRow)).text }}
            </AppBadge>
          </template>

          <template #cell-actions="{ row }">
            <div class="flex items-center justify-end gap-1">
              <AppSwitch
                :model-value="statusOf(row as TokenRow) === 1"
                :disabled="statusOf(row as TokenRow) >= 3"
                @update:model-value="toggleStatus(row as TokenRow, $event ? 1 : 2)"
              />
              <AppButton variant="ghost" size="icon" title="编辑" @click="openEdit(row as TokenRow)">
                <Pencil class="size-3.5" />
              </AppButton>
              <AppDropdown>
                <template #trigger>
                  <AppButton variant="ghost" size="icon" title="更多操作">
                    <span class="text-sm leading-none">···</span>
                  </AppButton>
                </template>
                <template #content>
                  <div class="flex flex-col gap-0.5">
                    <button class="menu-item" @click="copyKey(row as TokenRow)">
                      <Copy class="size-3.5" /> 复制密钥
                    </button>
                    <button class="menu-item" @click="copyConnectionInfo(row as TokenRow)">
                      <Link2 class="size-3.5" /> 复制连接信息
                    </button>
                    <button class="menu-item" @click="openCcSwitch(row as TokenRow)">
                      <ExternalLink class="size-3.5" /> CC Switch
                    </button>
                    <ChatPresetMenu
                      :presets="chatPresets"
                      :launching-id="launchingPresetId"
                      @open="openChatPreset"
                    />
                    <div class="my-1 border-t border-border" />
                    <button class="menu-item text-destructive" @click="confirmDelete(row as TokenRow)">
                      <Trash2 class="size-3.5" /> 删除
                    </button>
                  </div>
                </template>
              </AppDropdown>
            </div>
          </template>

          <template #empty>
            <AppButton size="sm" class="mt-3" @click="openCreate">
              <Plus class="size-3.5" /> 创建第一个密钥
            </AppButton>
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

    <TokenDrawer
      v-model="drawerOpen"
      :record="editing"
      :groups="groups"
      :models="models"
      :auto-groups="autoGroups"
      :max-auto-groups="maxAutoGroups"
      :default-use-auto-group="defaultUseAutoGroup"
      :quota-config="quotaConfig"
      @saved="onSaved"
    />

    <AppDialog v-model="deleteOpen" title="删除密钥" description="删除后使用该密钥的请求将立即失败，且不可恢复。">
      <p class="text-sm">确认删除密钥 <span class="font-medium">{{ deleting?.name }}</span> 吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="deleteOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="remove">确认删除</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="batchDeleteOpen" title="批量删除密钥" description="选中的密钥将被永久删除。">
      <p class="text-sm">确认删除选中的 {{ selectedCount }} 个密钥吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="batchDeleteOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="batchRemove">确认删除</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="ccOpen" title="CC Switch 导入" description="生成可导入 CC Switch 的链接">
      <div class="space-y-3">
        <div class="space-y-1.5">
          <label class="text-xs font-medium">应用</label>
          <AppSelect
            :model-value="ccApp"
            :options="ccAppOptions"
            @update:model-value="onCcAppChange"
          />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">配置名称</label>
          <AppInput v-model="ccName" placeholder="配置名称" />
        </div>
        <div v-for="field in ccModelFields" :key="field.key" class="space-y-1.5">
          <label class="text-xs font-medium">
            {{ field.label }}<span v-if="field.required" class="text-destructive"> *</span>
          </label>
          <AppInput
            v-model="ccModels[field.key]"
            :list="`cc-model-${field.key}`"
            placeholder="选择或输入模型名称"
          />
          <datalist :id="`cc-model-${field.key}`">
            <option v-for="model in models" :key="model" :value="model" />
          </datalist>
        </div>
        <div class="rounded-lg border border-border bg-muted/30 p-2">
          <p class="break-all font-mono text-[11px] text-muted-foreground">{{ ccUrl }}</p>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="ccOpen = false">关闭</AppButton>
        <AppButton
          variant="outline"
          :loading="pendingKeys[ccRow?.id ?? 0] !== undefined"
          @click="prepareAndCopyCc()"
        >
          复制导入链接
        </AppButton>
        <AppButton
          :loading="pendingKeys[ccRow?.id ?? 0] !== undefined"
          @click="openCcDirect()"
        >
          打开 CC Switch
        </AppButton>
      </template>
    </AppDialog>
  </div>
</template>

<style scoped>
.menu-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.4rem 0.55rem;
  font-size: 0.75rem;
  text-align: left;
  color: var(--muted-foreground);
  transition: background-color 0.15s, color 0.15s;
}
.menu-item:hover {
  background: var(--accent);
  color: var(--accent-foreground);
}
.menu-item.text-destructive {
  color: var(--destructive);
}
</style>
