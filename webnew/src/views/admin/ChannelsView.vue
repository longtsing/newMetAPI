<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  Boxes,
  ChevronDown,
  ChevronRight,
  Copy,
  DollarSign,
  Download,
  FlaskConical,
  Gauge,
  GripVertical,
  Key,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tags,
  Trash2,
  Undo2,
} from 'lucide-vue-next'

import ChannelDrawer from '@/components/channels/ChannelDrawer.vue'
import BalanceDetails from '@/components/channels/dialogs/BalanceDetails.vue'
import BatchSetTagDialog from '@/components/channels/dialogs/BatchSetTagDialog.vue'
import ChannelTestDialog from '@/components/channels/dialogs/ChannelTestDialog.vue'
import CodexUsageDialog from '@/components/channels/dialogs/CodexUsageDialog.vue'
import CopyChannelDialog from '@/components/channels/dialogs/CopyChannelDialog.vue'
import FetchModelsDialog from '@/components/channels/dialogs/FetchModelsDialog.vue'
import InferenceStatusDialog from '@/components/channels/dialogs/InferenceStatusDialog.vue'
import MultiKeyManageDialog from '@/components/channels/dialogs/MultiKeyManageDialog.vue'
import OllamaModelsDialog from '@/components/channels/dialogs/OllamaModelsDialog.vue'
import TagBatchEditDialog from '@/components/channels/dialogs/TagBatchEditDialog.vue'
import UpstreamUpdateDialog from '@/components/channels/dialogs/UpstreamUpdateDialog.vue'
import * as channelApi from '@/components/channels/channelApi'
import {
  applyPriorityPreview,
  normalizePriorityOrder,
  previewPriorityDrop,
  toRestoreChanges,
  type PriorityDrop,
  type PriorityOrder,
} from '@/components/channels/priorityOrder'
import {
  canEditSensitive,
  channelInfo,
  CHANNEL_TYPE_CODEX,
  CHANNEL_TYPE_OLLAMA,
  CHANNEL_STATUS,
  isBalanceQueryable,
  isInferenceChannel,
  isModelFetchable,
  isMultiKeyChannel,
  parseModelsList,
} from '@/components/channels/channelTypes'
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
import { copyText } from '@/lib/utils'
import { formatCurrencyFromUSD, formatQuota } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'
import type { ChannelItem } from '@/types/channel'

const auth = useAuthStore()
const security = useSecurityStore()

const CHANNEL_TYPES: Record<number, string> = {
  0: 'Unknown', 1: 'OpenAI', 2: 'MjProxy', 3: 'Azure', 4: 'Ollama', 5: 'MjProxyPlus',
  7: 'OhMyGPT', 8: 'Custom', 14: 'Anthropic', 15: '百度', 16: '智谱', 17: '阿里', 18: '讯飞',
  19: '360', 20: 'OpenRouter', 22: 'FastGPT', 23: '腾讯', 24: 'Gemini', 25: 'Moonshot',
  26: 'Zhipu GLM', 27: 'Perplexity', 31: '灵易万物', 33: 'AWS', 34: 'Cohere', 35: 'MiniMax',
  36: 'SunoAPI', 37: 'Dify', 38: 'Jina', 39: 'Cloudflare', 40: 'SiliconFlow', 41: 'Vertex AI',
  42: 'Mistral', 43: 'DeepSeek', 44: 'MokaAI', 45: 'VolcEngine', 46: '百度 V2', 47: 'Xinference',
  48: 'xAI', 49: 'Coze', 50: 'Kling', 51: '即梦', 52: 'Vidu', 53: 'Submodel', 54: 'Doubao',
  55: 'Sora', 56: 'Replicate', 57: 'Codex', 58: 'Advanced Custom', 59: 'Sub2API', 60: 'New API',
  61: 'Task Plugin', 62: 'vLLM', 63: 'SGLang',
}

const typeOptions = computed(() =>
  Object.entries(CHANNEL_TYPES)
    .map(([value, label]) => ({ label, value: Number(value) }))
    .sort((a, b) => a.value - b.value)
)

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '已启用', value: 'enabled' },
  { label: '已禁用', value: 'disabled' },
]

const sortOptions = [
  { label: '优先级', value: 'priority' },
  { label: 'ID', value: 'id' },
  { label: '名称', value: 'name' },
  { label: '余额', value: 'balance' },
  { label: '响应', value: 'response_time' },
  { label: '上次测试', value: 'test_time' },
]

const baseColumns: Column[] = [
  { key: 'id', label: 'ID', width: '64px' },
  { key: 'name', label: '渠道', width: '200px' },
  { key: 'type', label: '类型', width: '110px', hideOnMobile: true },
  { key: 'group', label: '分组', width: '100px', hideOnMobile: true },
  { key: 'tag', label: '标签', width: '100px', hideOnMobile: true },
  { key: 'models', label: '模型', width: '160px', hideOnMobile: true },
  { key: 'priority', label: '优先级', align: 'center', width: '90px', hideOnMobile: true },
  { key: 'weight', label: '权重', align: 'center', width: '80px', hideOnMobile: true },
  { key: 'balance', label: '余额', align: 'right', width: '140px' },
  { key: 'status', label: '状态', align: 'center', width: '95px' },
  { key: 'actions', label: '操作', align: 'right', width: '180px', sticky: true },
]

const batchMode = ref(false)

const columns = computed<Column[]>(() =>
  batchMode.value ? [{ key: 'select', label: '', width: '40px' }, ...baseColumns] : baseColumns
)

const rows = ref<ChannelItem[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const typeFilter = ref('')
const groupFilter = ref('')
const sortBy = ref('priority')
const sortDesc = ref(true)

const modelOptions = ref<string[]>([])
const groupOptions = ref<string[]>([])
const defaultBaseUrls = ref<Record<string, string>>({})

const selected = ref<Set<number>>(new Set())
const tagMode = ref(false)
const dragMode = ref(false)
const expandedTags = ref<Set<string>>(new Set())

const drawerOpen = ref(false)
const editing = ref<ChannelItem | null>(null)

type DialogName =
  | 'test' | 'fetchModels' | 'copy' | 'multiKey' | 'ollama'
  | 'codex' | 'inference' | 'upstream' | 'tagBatch' | 'batchTag'
  | 'balanceDetail' | 'balanceRaw' | 'delete' | 'batchDelete' | null

const dialog = ref<DialogName>(null)
const current = ref<ChannelItem | null>(null)
const busy = ref('')
const removing = ref(false)
const rawBalance = ref('')
const tagBatchTag = ref('')

const selectedCount = computed(() => selected.value.size)
const canSensitive = computed(() => canEditSensitive(auth.user))

interface TagRow extends ChannelItem {
  isTagRow: true
  tag: string
  children: ChannelItem[]
  /** 聚合值：子项优先级/权重不一致时不展示统一值。 */
  priority?: number
  weight?: number
}

/** 拖拽预览期间展示的顺序（服务端预览结果优先于本地即时预览）。 */
const orderedRows = computed<ChannelItem[]>(() => {
  if (previewOrder.value) {
    return applyPriorityPreview(rows.value, previewOrder.value, sortDesc.value)
  }
  if (previewDrop.value) {
    return previewPriorityDrop(rows.value, previewDrop.value, sortDesc.value)
  }
  return rows.value
})

/**
 * 标签模式下服务端已按标签聚合分页：params.tag_mode=true 时，后端返回当前
 * 页标签下的全部渠道，total 为标签数量。这里只做展示层分组，不再对当前页
 * 的渠道做截取，因此跨页标签也能正确统计。
 */
const displayRows = computed<Array<ChannelItem | TagRow>>(() => {
  if (!tagMode.value) return orderedRows.value
  const map = new Map<string, ChannelItem[]>()
  orderedRows.value.forEach((row) => {
    const tag = row.tag || ''
    if (!map.has(tag)) map.set(tag, [])
    map.get(tag)!.push(row)
  })
  const result: Array<ChannelItem | TagRow> = []
  let index = 0
  map.forEach((children, tag) => {
    if (tag && children.length > 1) {
      index += 1
      const priorities = children.map((c) => c.priority ?? 0)
      const weights = children.map((c) => c.weight ?? 0)
      const uniform = (values: number[]) =>
        values.every((v) => v === values[0]) ? values[0] : undefined
      result.push({
        id: -index,
        name: `标签：${tag}`,
        type: 0,
        status: children.some((c) => c.status === CHANNEL_STATUS.ENABLED) ? 1 : 2,
        tag,
        children,
        isTagRow: true,
        priority: uniform(priorities),
        weight: uniform(weights),
        used_quota: children.reduce((sum, c) => sum + (c.used_quota || 0), 0),
      } as TagRow)
    } else {
      result.push(...children)
    }
  })
  return result
})

function isTagRow(row: ChannelItem | TagRow): row is TagRow {
  return (row as TagRow).isTagRow === true
}

function typeLabel(type: number): string {
  return CHANNEL_TYPES[type] || `类型 ${type}`
}

async function load() {
  loading.value = true
  try {
    const params: Record<string, string | number | boolean> = {
      p: page.value,
      page_size: pageSize.value,
      sort_by: sortBy.value,
      sort_order: sortDesc.value ? 'desc' : 'asc',
    }
    if (keyword.value.trim()) params.keyword = keyword.value.trim()
    if (statusFilter.value) params.status = statusFilter.value
    if (typeFilter.value) params.type = Number(typeFilter.value)
    if (groupFilter.value) params.group = groupFilter.value
    // 服务端按标签聚合分页：total 为标签数，items 为当前页标签下的全部渠道。
    params.tag_mode = tagMode.value
    const res = await channelApi.getChannels(params)
    const payload = res.data
    const list = payload?.items ?? []
    rows.value = list
    total.value = payload?.total ?? list.length
    selected.value = new Set()
  } catch (error) {
    toastFromError(error, '加载渠道失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  try {
    const [modelsRes, groupsRes, urlsRes] = await Promise.all([
      channelApi.getEnabledModels(),
      channelApi.getGroups(),
      channelApi.getDefaultBaseUrls(),
    ])
    modelOptions.value = modelsRes.data ?? []
    groupOptions.value = groupsRes.data ?? []
    defaultBaseUrls.value = urlsRes.data ?? {}
  } catch {
    // 保留默认选项
  }
}

watch(batchMode, (enabled) => {
  if (!enabled) selected.value = new Set()
})

watch(tagMode, () => {
  page.value = 1
  expandedTags.value = new Set()
  void load()
})

watch([dragMode, sortBy], () => clearDragState())

let searchTimer: number | undefined
watch(keyword, () => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 500)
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

function changeSort(field: string | number) {
  sortBy.value = String(field)
  page.value = 1
  void load()
}

function toggleSortOrder() {
  sortDesc.value = !sortDesc.value
  page.value = 1
  void load()
}

function toggleSelect(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function toggleAll() {
  if (selected.value.size === rows.value.length) selected.value = new Set()
  else selected.value = new Set(rows.value.map((r) => r.id))
}

function toggleTag(tag: string) {
  const next = new Set(expandedTags.value)
  if (next.has(tag)) next.delete(tag)
  else next.add(tag)
  expandedTags.value = next
}

function openCreate() {
  if (!canSensitive.value) return
  editing.value = null
  drawerOpen.value = true
}

function openEdit(row: ChannelItem) {
  if (!canSensitive.value) return
  editing.value = row
  drawerOpen.value = true
}

function onSaved() {
  void load()
}

function openDialog(name: DialogName, row: ChannelItem | null = null) {
  current.value = row
  dialog.value = name
}

function closeDialog() {
  dialog.value = null
  current.value = null
}

async function toggle(row: ChannelItem, next?: number) {
  const status = next ?? (row.status === CHANNEL_STATUS.ENABLED ? CHANNEL_STATUS.MANUAL_DISABLED : CHANNEL_STATUS.ENABLED)
  try {
    await channelApi.updateChannelStatus(row.id, status)
    row.status = status
    toast.success(status === CHANNEL_STATUS.ENABLED ? '渠道已启用' : '渠道已禁用')
  } catch (error) {
    toastFromError(error, '状态切换失败')
  }
}

async function batchToggle(status: number) {
  try {
    const res = await channelApi.batchUpdateChannelStatus([...selected.value], status)
    toast.success(status === CHANNEL_STATUS.ENABLED ? '渠道已批量启用' : '渠道已批量禁用' + (res.data ? `（${res.data}）` : ''))
    selected.value = new Set()
    await load()
  } catch (error) {
    toastFromError(error, '批量操作失败')
  }
}

/** 快捷直连测试：不打开对话框，直接调用测试接口并 toast 结果。 */
async function directTest(row: ChannelItem) {
  busy.value = `test-${row.id}`
  try {
    const params: Record<string, string | boolean> = {}
    if (row.test_model) params.model = row.test_model
    const res = await channelApi.testChannel(row.id, params)
    if (res.success) {
      const rt = res.data?.response_time ?? (typeof res.time === 'number' ? Math.round(res.time * 1000) : undefined)
      toast.success(`渠道 ${row.name} 测试成功` + (rt ? ` · ${rt} ms` : ''))
    } else {
      toast.error(`渠道 ${row.name} 测试失败：${res.message || '未知错误'}`)
    }
  } catch (error) {
    toastFromError(error, '测试失败')
  } finally {
    busy.value = ''
  }
}

async function testAllChannels() {
  try {
    await channelApi.testAllChannels()
    toast.success('已开始测试全部启用渠道，请稍后刷新查看结果')
  } catch (error) {
    toastFromError(error, '测试全部渠道失败')
  }
}

async function updateAllBalances() {
  try {
    const res = await channelApi.updateAllChannelsBalance()
    if (res.data?.started === false) toast.info(res.message || '已有余额更新任务在运行')
    else toast.success('余额更新已在后台开始')
  } catch (error) {
    toastFromError(error, '更新全部余额失败')
  }
}

async function detectAllUpdates() {
  try {
    await channelApi.detectAllUpdates()
    toast.success('已开始检测全部上游更新，请稍后刷新查看结果')
  } catch (error) {
    toastFromError(error, '批量检测失败')
  }
}

async function applyAllUpdates() {
  try {
    const res = await channelApi.applyAllUpdates()
    toast.success(`已应用 ${res.data?.processed_channels ?? 0} 个渠道的上游更新`)
    await load()
  } catch (error) {
    toastFromError(error, '批量应用更新失败')
  }
}

async function repairConsistency() {
  try {
    const res = await channelApi.fixChannelAbilities()
    toast.success(`一致性修复完成：成功 ${res.data?.success ?? 0}，失败 ${res.data?.fails ?? 0}`)
    await load()
  } catch (error) {
    toastFromError(error, '修复一致性失败')
  }
}

async function deleteAllDisabled() {
  if (!canSensitive.value) return
  try {
    const res = await channelApi.deleteDisabledChannels()
    toast.success(`已删除 ${res.data ?? 0} 个禁用渠道`)
    await load()
  } catch (error) {
    toastFromError(error, '删除禁用渠道失败')
  }
}

/** 余额单元格点击：内置渠道刷新余额，Codex 打开用量，推理渠道打开状态。 */
async function queryBalance(row: ChannelItem) {
  if (!isBalanceQueryable(row)) return
  if (row.type === CHANNEL_TYPE_CODEX) {
    openDialog('codex', row)
    return
  }
  if (isInferenceChannel(row)) {
    openDialog('inference', row)
    return
  }
  busy.value = `balance-${row.id}`
  try {
    const res = await channelApi.updateChannelBalance(row.id)
    const detail = res.balance_detail
    if (detail) {
      const amount = detail.amount
      toast.success(detail.unlimited ? '余额不限量' : amount != null ? `余额：${amount}` : '余额已刷新')
    } else if (res.raw_response !== undefined) {
      rawBalance.value = res.raw_response
      openDialog('balanceRaw', row)
    } else {
      toast.success('余额已刷新')
    }
    await load()
  } catch (error) {
    toastFromError(error, '刷新余额失败')
  } finally {
    busy.value = ''
  }
}

async function revealKey(row: ChannelItem) {
  busy.value = `key-${row.id}`
  try {
    const proof = await security.requestProof({
      scope: 'channel.key.read',
      context: { channel_id: row.id },
      title: '查看渠道密钥',
      description: `查看渠道 ${row.name} 的密钥需要重新验证身份。`,
    })
    if (!proof) return
    const res = await channelApi.getChannelKey(row.id, proof)
    const key = res.data?.key
    if (!key) throw new Error(res.message || '无法获取密钥')
    if (await copyText(key)) toast.success('渠道密钥已复制')
    else toast.error('复制失败')
  } catch (error) {
    toastFromError(error, '查看密钥失败')
  } finally {
    busy.value = ''
  }
}

async function updateField(row: ChannelItem, field: 'priority' | 'weight', value: number) {
  try {
    await channelApi.updateChannel(row.id, { [field]: value })
    ;(row as Record<string, unknown>)[field] = value
    toast.success(`${field === 'priority' ? '优先级' : '权重'}已更新`)
  } catch (error) {
    toastFromError(error, '更新失败')
  }
}

async function updateTagField(tag: string, field: 'priority' | 'weight', value: number) {
  try {
    await channelApi.editTagChannels({ tag, [field]: value })
    toast.success(`标签 ${tag} 的${field === 'priority' ? '优先级' : '权重'}已更新`)
    await load()
  } catch (error) {
    toastFromError(error, '更新失败')
  }
}

async function toggleTagStatus(tag: string, status: number) {
  try {
    if (status === CHANNEL_STATUS.ENABLED) await channelApi.enableTagChannels(tag)
    else await channelApi.disableTagChannels(tag)
    toast.success(status === CHANNEL_STATUS.ENABLED ? '标签渠道已启用' : '标签渠道已禁用')
    await load()
  } catch (error) {
    toastFromError(error, '操作失败')
  }
}

/* --------------------------- 优先级拖拽 --------------------------- */
const dragId = ref<number | null>(null)
const orderRevision = ref('')
const dragActive = ref(false)
const orderSaving = ref(false)
const previewDrop = ref<PriorityDrop | null>(null)
const previewOrder = ref<PriorityOrder | null>(null)
const previewPreparing = ref(false)
/** 撤销栈：保存成功后压入，点击撤销弹出最近一次。 */
const undoStack = ref<PriorityOrder[]>([])
let previewTimer: number | undefined
let previewSerial = 0
let committed = false

function canDrag(): boolean {
  return dragMode.value && canSensitive.value && sortBy.value === 'priority' && !tagMode.value
}

function clearDragState() {
  window.clearTimeout(previewTimer)
  previewSerial += 1
  dragId.value = null
  dragActive.value = false
  previewDrop.value = null
  previewOrder.value = null
  previewPreparing.value = false
}

async function startDrag(row: ChannelItem, event?: DragEvent) {
  if (!canDrag()) return
  committed = false
  clearDragState()
  if (event?.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(row.id))
  }
  try {
    const res = await channelApi.getChannelPriorityOrder()
    const order = normalizePriorityOrder(
      res.data as Record<string, unknown> | undefined
    )
    orderRevision.value = order?.revision ?? ''
  } catch {
    orderRevision.value = ''
  }
  dragId.value = row.id
  dragActive.value = true
}

/** 根据指针在目标行中的相对位置判断：落入同层或插入到层前/层后。 */
function resolvePosition(event: DragEvent): 'before' | 'after' | 'same' {
  const target = event.currentTarget as HTMLElement | null
  const el = target?.closest('tr') ?? target
  if (!el) return 'same'
  const rect = el.getBoundingClientRect()
  const offset = event.clientY - rect.top
  const edge = Math.min(28, rect.height * 0.25)
  if (offset < edge) return sortDesc.value ? 'before' : 'after'
  if (offset > rect.height - edge) return sortDesc.value ? 'after' : 'before'
  return 'same'
}

function onRowDragOver(target: ChannelItem, event: DragEvent) {
  if (!canDrag() || dragId.value == null || dragId.value === target.id) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const position = resolvePosition(event)
  const current = previewDrop.value
  if (current?.target_id === target.id && current.position === position) return

  previewDrop.value = { id: dragId.value, target_id: target.id, position }
  previewOrder.value = null
  previewPreparing.value = true
  window.clearTimeout(previewTimer)
  const serial = ++previewSerial
  const drop = previewDrop.value
  // 悬停 200ms 后再请求服务端预览，避免指针移动时频繁调用。
  previewTimer = window.setTimeout(async () => {
    if (serial !== previewSerial || dragId.value == null) return
    try {
      const res = await channelApi.reorderChannelPriority({
        ...drop,
        revision: orderRevision.value,
        preview: true,
      })
      if (serial !== previewSerial) return
      previewOrder.value = normalizePriorityOrder(
        res.data as Record<string, unknown> | undefined,
        orderRevision.value
      )
    } catch {
      if (serial === previewSerial) previewOrder.value = null
    } finally {
      if (serial === previewSerial) previewPreparing.value = false
    }
  }, 200)
}

async function dropOn(target: ChannelItem, event?: DragEvent) {
  if (!canDrag() || dragId.value == null || dragId.value === target.id) return
  event?.preventDefault()
  const moving = dragId.value
  const drop: PriorityDrop = previewDrop.value?.target_id === target.id
    ? previewDrop.value
    : { id: moving, target_id: target.id, position: resolvePosition(event as DragEvent) }
  committed = true
  window.clearTimeout(previewTimer)
  orderSaving.value = true
  busy.value = `order-${moving}`
  try {
    const res = await channelApi.reorderChannelPriority({
      ...drop,
      revision: orderRevision.value,
    })
    const order = normalizePriorityOrder(
      res.data as Record<string, unknown> | undefined,
      orderRevision.value
    )
    if (order && order.changes.length) undoStack.value = [...undoStack.value, order]
    toast.success('优先级已更新')
    clearDragState()
    await load()
  } catch (error) {
    clearDragState()
    toastFromError(error, '调整优先级失败')
  } finally {
    busy.value = ''
    orderSaving.value = false
  }
}

function onDragEnd() {
  window.clearTimeout(previewTimer)
  previewSerial += 1
  if (!committed) clearDragState()
  committed = false
}

const previewStatus = computed(() => {
  if (orderSaving.value) return '正在保存优先级…'
  if (previewPreparing.value) return '正在计算新优先级…'
  if (previewDrop.value && previewOrder.value) {
    const newPriority =
      previewOrder.value.items.find((i) => i.id === previewDrop.value!.id)?.priority ?? 0
    const visible = new Set(rows.value.map((r) => r.id))
    const hidden = previewOrder.value.changes.filter(
      (c) => !visible.has(c.id)
    ).length
    const suffix = previewDrop.value.position === 'same'
      ? '加入同一优先级层'
      : '插入新的优先级层'
    return `新优先级 ${newPriority} · 影响 ${previewOrder.value.changes.length} 个渠道` +
      (hidden ? `（视图外 ${hidden} 个）` : '') + ` · ${suffix}`
  }
  if (dragActive.value) return '放在层级之间插入新优先级，放在中间加入同层'
  if (undoStack.value.length) return '优先级已保存，可撤销'
  return ''
})

async function undoPriority() {
  const last = undoStack.value.at(-1)
  if (!last || orderSaving.value || dragActive.value) return
  orderSaving.value = true
  try {
    const res = await channelApi.reorderChannelPriority({
      revision: last.revision,
      restore: toRestoreChanges(last),
    })
    const order = normalizePriorityOrder(
      res.data as Record<string, unknown> | undefined,
      last.revision
    )
    if (order && order.changes.length) undoStack.value = [...undoStack.value, order]
    else undoStack.value = undoStack.value.slice(0, -1)
    toast.success('已撤销上次优先级调整')
    await load()
  } catch (error) {
    toastFromError(error, '撤销失败')
  } finally {
    orderSaving.value = false
  }
}

function confirmDelete(row: ChannelItem) {
  if (!canSensitive.value) return
  openDialog('delete', row)
}

async function remove() {
  if (!current.value || !canSensitive.value) return
  removing.value = true
  try {
    await channelApi.deleteChannel(current.value.id)
    toast.success('渠道已删除')
    closeDialog()
    await load()
  } catch (error) {
    toastFromError(error, '删除失败')
  } finally {
    removing.value = false
  }
}

async function batchRemove() {
  if (!canSensitive.value) return
  removing.value = true
  try {
    await channelApi.batchDeleteChannels([...selected.value])
    toast.success('渠道已批量删除')
    closeDialog()
    selected.value = new Set()
    await load()
  } catch (error) {
    toastFromError(error, '批量删除失败')
  } finally {
    removing.value = false
  }
}

function openTagBatch(tag: string) {
  tagBatchTag.value = tag
  openDialog('tagBatch')
}

onMounted(() => {
  void load()
  void loadOptions()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="渠道" description="管理上游模型服务，配置路由、权重与分组" :icon="Radio">
      <template #actions>
        <div class="hidden items-center gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 sm:flex">
          <label class="flex cursor-pointer items-center gap-1.5 text-xs">
            <ListChecks class="size-3.5" /> 批量
            <AppSwitch :model-value="batchMode" @update:model-value="batchMode = $event" />
          </label>
          <span class="h-4 w-px bg-border" />
          <label class="flex cursor-pointer items-center gap-1.5 text-xs">
            <Tags class="size-3.5" /> 标签模式
            <AppSwitch :model-value="tagMode" @update:model-value="tagMode = $event" />
          </label>
          <span class="h-4 w-px bg-border" />
          <label class="flex cursor-pointer items-center gap-1.5 text-xs">
            排序
            <AppSelect :model-value="sortBy" :options="sortOptions" size="sm" class="w-24" @update:model-value="changeSort" />
            <AppButton size="sm" variant="ghost" :title="sortDesc ? '降序' : '升序'" @click="toggleSortOrder">
              <ArrowDown v-if="sortDesc" class="size-3.5" />
              <ArrowUp v-else class="size-3.5" />
            </AppButton>
          </label>
          <span class="h-4 w-px bg-border" />
          <label class="flex cursor-pointer items-center gap-1.5 text-xs">
            拖拽排序
            <AppSwitch :model-value="dragMode" @update:model-value="dragMode = $event" />
          </label>
        </div>
        <AppDropdown>
          <template #trigger>
            <AppButton size="sm" variant="outline">更多 <MoreHorizontal class="size-3.5" /></AppButton>
          </template>
          <template #content>
            <div class="flex flex-col gap-0.5">
              <button class="menu-item sm:hidden" @click="batchMode = !batchMode"><ListChecks class="size-3.5" /> {{ batchMode ? '关闭批量' : '批量操作' }}</button>
              <button class="menu-item sm:hidden" @click="tagMode = !tagMode"><Tags class="size-3.5" /> {{ tagMode ? '关闭标签模式' : '标签模式' }}</button>
              <button class="menu-item" @click="testAllChannels"><FlaskConical class="size-3.5" /> 测试全部渠道</button>
              <button class="menu-item" @click="updateAllBalances"><DollarSign class="size-3.5" /> 更新全部余额</button>
              <div class="my-1 border-t border-border" />
              <button class="menu-item" @click="detectAllUpdates"><RefreshCw class="size-3.5" /> 检测全部上游更新</button>
              <button class="menu-item" @click="applyAllUpdates"><Download class="size-3.5" /> 应用全部上游更新</button>
              <button class="menu-item" @click="repairConsistency"><SlidersHorizontal class="size-3.5" /> 修复渠道一致性</button>
              <div class="my-1 border-t border-border" />
              <button class="menu-item text-destructive" :class="{ 'opacity-50': !canSensitive }" @click="deleteAllDisabled"><Trash2 class="size-3.5" /> 删除全部禁用渠道</button>
            </div>
          </template>
        </AppDropdown>
        <AppButton size="sm" variant="outline" @click="load">刷新</AppButton>
        <AppButton size="sm" :disabled="!canSensitive" @click="openCreate">
          <Plus class="size-3.5" /> 新建渠道
        </AppButton>
      </template>
    </PageHeader>

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div class="relative w-full sm:w-52">
          <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="keyword" size="sm" class="pl-8" placeholder="搜索渠道名称" />
        </div>
        <AppSelect v-model="statusFilter" :options="statusOptions" size="sm" class="w-28" @update:model-value="page = 1; load()" />
        <AppSelect v-model="typeFilter" :options="[{ label: '全部类型', value: '' }, ...typeOptions]" size="sm" class="w-32" @update:model-value="page = 1; load()" />
        <AppSelect v-model="groupFilter" :options="[{ label: '全部分组', value: '' }, ...groupOptions.map((g) => ({ label: g, value: g }))]" size="sm" class="w-28" @update:model-value="page = 1; load()" />
        <p class="ml-auto text-xs text-muted-foreground">
          共 {{ total }} {{ tagMode ? '个标签' : '个渠道' }}
        </p>
      </div>

      <div v-if="selectedCount" class="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-4 py-2">
        <p class="text-xs font-medium">已选择 {{ selectedCount }} 项</p>
        <AppButton size="sm" variant="outline" @click="batchToggle(1)"><Power class="size-3.5" /> 批量启用</AppButton>
        <AppButton size="sm" variant="outline" @click="batchToggle(2)"><PowerOff class="size-3.5" /> 批量禁用</AppButton>
        <AppButton size="sm" variant="outline" @click="openDialog('batchTag')"><Tags class="size-3.5" /> 设置标签</AppButton>
        <AppButton size="sm" variant="destructive" :disabled="!canSensitive" @click="openDialog('batchDelete')">
          <Trash2 class="size-3.5" /> 批量删除
        </AppButton>
        <AppButton size="sm" variant="ghost" @click="selected = new Set()">取消选择</AppButton>
      </div>

      <div
        v-if="previewStatus"
        class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2 text-xs text-muted-foreground"
      >
        <span role="status">{{ previewStatus }}</span>
        <AppButton
          v-if="undoStack.length && !dragActive"
          size="sm"
          variant="ghost"
          :disabled="orderSaving"
          @click="undoPriority"
        >
          <Undo2 class="size-3.5" /> 撤销
        </AppButton>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="displayRows"
          :loading="loading"
          empty-title="还没有配置渠道"
          :min-width="tagMode ? '1320px' : '1220px'"
        >
          <template #cell-select="{ row }">
            <input
              v-if="!isTagRow(row as ChannelItem | TagRow)"
              type="checkbox"
              class="size-3.5 accent-primary"
              :checked="selected.has((row as ChannelItem).id)"
              @change="toggleSelect((row as ChannelItem).id)"
            />
          </template>

          <template #cell-id="{ row }">
            <template v-if="isTagRow(row as ChannelItem | TagRow)">
              <AppButton size="sm" variant="ghost" @click="toggleTag((row as TagRow).tag)">
                <ChevronDown v-if="expandedTags.has((row as TagRow).tag)" class="size-3.5" />
                <ChevronRight v-else class="size-3.5" />
              </AppButton>
            </template>
            <span v-else class="font-mono text-xs text-muted-foreground">#{{ (row as ChannelItem).id }}</span>
          </template>

          <template #cell-name="{ row }">
            <template v-if="isTagRow(row as ChannelItem | TagRow)">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold">{{ (row as TagRow).name }}</span>
                <AppBadge variant="info">{{ (row as TagRow).children.length }} 个渠道</AppBadge>
              </div>
            </template>
            <div
              v-else
              class="min-w-0 rounded"
              :class="{
                'ring-1 ring-primary/60 bg-primary/10':
                  previewDrop?.target_id === (row as ChannelItem).id ||
                  (previewDrop?.position === 'same' &&
                    previewOrder?.items.some(
                      (i) => i.id === (row as ChannelItem).id && i.priority != null && i.priority === previewOrder?.items.find((p) => p.id === previewDrop?.id)?.priority
                    )),
              }"
              @dragover="onRowDragOver(row as ChannelItem, $event)"
              @drop="dropOn(row as ChannelItem, $event)"
            >
              <div class="flex items-center gap-1.5">
                <p class="truncate text-sm font-medium">{{ (row as ChannelItem).name }}</p>
                <template v-if="isModelFetchable(row as ChannelItem) && channelApi.parseUpstreamUpdateMeta(row as ChannelItem).enabled">
                  <AppBadge
                    v-if="channelApi.parseUpstreamUpdateMeta(row as ChannelItem).pendingAddModels.length"
                    variant="success"
                    class="cursor-pointer"
                    @click="openDialog('upstream', row as ChannelItem)"
                  >
                    +{{ channelApi.parseUpstreamUpdateMeta(row as ChannelItem).pendingAddModels.length }}
                  </AppBadge>
                  <AppBadge
                    v-if="channelApi.parseUpstreamUpdateMeta(row as ChannelItem).pendingRemoveModels.length"
                    variant="danger"
                    class="cursor-pointer"
                    @click="openDialog('upstream', row as ChannelItem)"
                  >
                    -{{ channelApi.parseUpstreamUpdateMeta(row as ChannelItem).pendingRemoveModels.length }}
                  </AppBadge>
                </template>
              </div>
              <p class="truncate text-[11px] text-muted-foreground">{{ (row as ChannelItem).base_url || '使用默认地址' }}</p>
            </div>
          </template>

          <template #cell-type="{ row }">
            <template v-if="isTagRow(row as ChannelItem | TagRow)">
              <AppBadge variant="info">标签聚合</AppBadge>
            </template>
            <div v-else class="flex items-center gap-1">
              <AppBadge variant="outline">{{ typeLabel((row as ChannelItem).type) }}</AppBadge>
              <AppBadge v-if="isMultiKeyChannel(row as ChannelItem)" variant="secondary" :title="channelInfo(row as ChannelItem).multi_key_mode === 'polling' ? '多密钥：轮询' : '多密钥：随机'">
                {{ channelInfo(row as ChannelItem).multi_key_mode === 'polling' ? '轮询' : '随机' }}
              </AppBadge>
            </div>
          </template>

          <template #cell-group="{ row }">
            <span v-if="!isTagRow(row as ChannelItem | TagRow)" class="text-xs text-muted-foreground">
              {{ (row as ChannelItem).group || 'default' }}
            </span>
          </template>

          <template #cell-tag="{ row }">
            <span v-if="!isTagRow(row as ChannelItem | TagRow) && (row as ChannelItem).tag" class="text-xs">
              <AppBadge variant="secondary">{{ (row as ChannelItem).tag }}</AppBadge>
            </span>
            <span v-else-if="!isTagRow(row as ChannelItem | TagRow)" class="text-xs text-muted-foreground">-</span>
          </template>

          <template #cell-models="{ row }">
            <span v-if="!isTagRow(row as ChannelItem | TagRow)" class="text-xs text-muted-foreground">
              {{ parseModelsList((row as ChannelItem).models).length }} 个 ·
              {{ parseModelsList((row as ChannelItem).models).slice(0, 2).join(', ') || '全部' }}
            </span>
          </template>

          <template #cell-priority="{ row }">
            <div v-if="!isTagRow(row as ChannelItem | TagRow)" class="flex items-center justify-center gap-1">
              <input
                type="number"
                class="w-14 rounded border border-border bg-background px-1 py-0.5 text-center text-xs tabular-nums"
                :value="(row as ChannelItem).priority ?? 0"
                @change="updateField(row as ChannelItem, 'priority', Number(($event.target as HTMLInputElement).value))"
              />
              <span v-if="busy === `order-${(row as ChannelItem).id}`" class="text-[10px] text-muted-foreground">…</span>
            </div>
            <div v-else class="flex items-center justify-center gap-1">
              <input
                type="number"
                class="w-14 rounded border border-border bg-background px-1 py-0.5 text-center text-xs tabular-nums"
                :value="(row as TagRow).priority ?? 0"
                @change="updateTagField((row as TagRow).tag, 'priority', Number(($event.target as HTMLInputElement).value))"
              />
            </div>
          </template>

          <template #cell-weight="{ row }">
            <input
              v-if="!isTagRow(row as ChannelItem | TagRow)"
              type="number"
              class="mx-auto w-12 rounded border border-border bg-background px-1 py-0.5 text-center text-xs tabular-nums"
              :value="(row as ChannelItem).weight ?? 0"
              @change="updateField(row as ChannelItem, 'weight', Number(($event.target as HTMLInputElement).value))"
            />
            <input
              v-else
              type="number"
              class="mx-auto w-12 rounded border border-border bg-background px-1 py-0.5 text-center text-xs tabular-nums"
              :value="(row as TagRow).weight ?? 0"
              @change="updateTagField((row as TagRow).tag, 'weight', Number(($event.target as HTMLInputElement).value))"
            />
          </template>

          <template #cell-balance="{ row }">
            <template v-if="isTagRow(row as ChannelItem | TagRow)">
              <span class="text-xs text-muted-foreground">
                已用 {{ formatQuota((row as TagRow).children.reduce((sum, c) => sum + (c.used_quota || 0), 0)) }}
              </span>
            </template>
            <div v-else class="flex items-center justify-end gap-1">
              <span class="tabular-nums text-xs text-muted-foreground">已用 {{ formatQuota((row as ChannelItem).used_quota) }}</span>
              <AppButton
                size="sm"
                variant="ghost"
                class="text-xs"
                :title="(row as ChannelItem).type === CHANNEL_TYPE_CODEX ? '查看 Codex 用量' : isInferenceChannel(row as ChannelItem) ? '查看推理状态' : '点击刷新余额'"
                :loading="busy === `balance-${(row as ChannelItem).id}`"
                @click="queryBalance(row as ChannelItem)"
              >
                <template v-if="(row as ChannelItem).type === CHANNEL_TYPE_CODEX">账户信息</template>
                <template v-else-if="isInferenceChannel(row as ChannelItem)">{{ (row as ChannelItem).type === 63 ? 'SGLang' : 'vLLM' }}</template>
                <template v-else>{{ formatCurrencyFromUSD((row as ChannelItem).balance) }}</template>
              </AppButton>
            </div>
          </template>

          <template #cell-status="{ row }">
            <div v-if="!isTagRow(row as ChannelItem | TagRow)" class="flex flex-col items-center gap-1">
              <AppSwitch :model-value="(row as ChannelItem).status === 1" @update:model-value="toggle(row as ChannelItem, $event ? 1 : 2)" />
              <span class="text-[10px] text-muted-foreground">
                {{ (row as ChannelItem).status === 1 ? '启用' : (row as ChannelItem).status === 3 ? '自动禁用' : '已禁用' }}
              </span>
            </div>
            <AppBadge v-else :variant="(row as TagRow).status === 1 ? 'success' : 'secondary'">
              {{ (row as TagRow).status === 1 ? '活跃' : '停用' }}
            </AppBadge>
          </template>

          <template #cell-actions="{ row }">
            <div v-if="isTagRow(row as ChannelItem | TagRow)" class="flex items-center justify-end gap-1">
              <AppButton size="sm" variant="ghost" title="启用标签" @click="toggleTagStatus((row as TagRow).tag, 1)"><Power class="size-3.5" /></AppButton>
              <AppButton size="sm" variant="ghost" title="禁用标签" @click="toggleTagStatus((row as TagRow).tag, 2)"><PowerOff class="size-3.5" /></AppButton>
              <AppButton size="sm" variant="ghost" title="批量编辑标签" @click="openTagBatch((row as TagRow).tag)"><Pencil class="size-3.5" /></AppButton>
            </div>
            <div v-else class="flex items-center justify-end gap-1">
              <AppButton
                v-if="canDrag()"
                size="sm"
                variant="ghost"
                :class="dragActive ? 'text-primary' : ''"
                title="拖动调整优先级；放在层级之间插入新层，放在中间加入同层"
                :draggable="true"
                @dragstart="startDrag(row as ChannelItem, $event)"
                @dragend="onDragEnd"
                @dragover.prevent="onRowDragOver(row as ChannelItem, $event)"
                @drop="dropOn(row as ChannelItem, $event)"
              >
                <GripVertical class="size-3.5" />
              </AppButton>
              <AppButton variant="ghost" size="icon" title="快捷测试" :loading="busy === `test-${(row as ChannelItem).id}`" @click="directTest(row as ChannelItem)">
                <Gauge class="size-3.5" />
              </AppButton>
              <AppButton variant="ghost" size="icon" title="编辑" :disabled="!canSensitive" @click="openEdit(row as ChannelItem)">
                <Pencil class="size-3.5" />
              </AppButton>
              <AppDropdown>
                <template #trigger>
                  <AppButton variant="ghost" size="icon" title="更多操作">
                    <MoreHorizontal class="size-4" />
                  </AppButton>
                </template>
                <template #content>
                  <div class="flex flex-col gap-0.5">
                    <button class="menu-item" @click="openDialog('test', row as ChannelItem)"><FlaskConical class="size-3.5" /> 测试连接（可选端点）</button>
                    <button v-if="isBalanceQueryable(row as ChannelItem)" class="menu-item" @click="queryBalance(row as ChannelItem)"><DollarSign class="size-3.5" /> 查询余额</button>
                    <button v-if="(row as ChannelItem).balance_detail" class="menu-item" @click="openDialog('balanceDetail', row as ChannelItem)"><DollarSign class="size-3.5" /> 余额明细</button>
                    <button class="menu-item" @click="openDialog('fetchModels', row as ChannelItem)"><Download class="size-3.5" /> 拉取模型</button>
                    <button v-if="isModelFetchable(row as ChannelItem)" class="menu-item" @click="openDialog('upstream', row as ChannelItem)"><RefreshCw class="size-3.5" /> 检测上游更新</button>
                    <button v-if="(row as ChannelItem).type === CHANNEL_TYPE_OLLAMA" class="menu-item" @click="openDialog('ollama', row as ChannelItem)"><Boxes class="size-3.5" /> Ollama 模型管理</button>
                    <div class="my-1 border-t border-border" />
                    <button class="menu-item" :class="{ 'opacity-50': !canSensitive }" @click="canSensitive && openDialog('copy', row as ChannelItem)"><Copy class="size-3.5" /> 复制渠道</button>
                    <button v-if="isMultiKeyChannel(row as ChannelItem)" class="menu-item" @click="openDialog('multiKey', row as ChannelItem)"><Key class="size-3.5" /> 多密钥管理</button>
                    <button v-if="auth.isRoot" class="menu-item" @click="revealKey(row as ChannelItem)"><Copy class="size-3.5" /> 查看并复制密钥</button>
                    <div class="my-1 border-t border-border" />
                    <button class="menu-item text-destructive" :class="{ 'opacity-50': !canSensitive }" @click="confirmDelete(row as ChannelItem)"><Trash2 class="size-3.5" /> 删除</button>
                  </div>
                </template>
              </AppDropdown>
            </div>
          </template>

          <template #empty>
            <AppButton size="sm" class="mt-3" :disabled="!canSensitive" @click="openCreate">
              <Plus class="size-3.5" /> 创建第一个渠道
            </AppButton>
          </template>
        </DataTable>
      </div>

      <div class="border-t border-border px-4 py-2">
        <AppPagination :page="page" :page-size="pageSize" :total="total" @update:page="changePage" @update:page-size="changePageSize" />
      </div>
    </div>

    <ChannelDrawer
      v-model="drawerOpen"
      :channel="editing"
      :type-options="typeOptions"
      :model-options="modelOptions"
      :group-options="groupOptions"
      :default-base-urls="defaultBaseUrls"
      @saved="onSaved"
    />

    <ChannelTestDialog :model-value="dialog === 'test'" :channel="current" @tested="onSaved" @update:model-value="!$event && closeDialog()" />
    <FetchModelsDialog :model-value="dialog === 'fetchModels'" :channel="current" @saved="onSaved" @update:model-value="!$event && closeDialog()" />
    <CopyChannelDialog :model-value="dialog === 'copy'" :channel="current" @copied="onSaved" @update:model-value="!$event && closeDialog()" />
    <MultiKeyManageDialog :model-value="dialog === 'multiKey'" :channel="current" @changed="onSaved" @update:model-value="!$event && closeDialog()" />
    <OllamaModelsDialog :model-value="dialog === 'ollama'" :channel="current" @saved="onSaved" @update:model-value="!$event && closeDialog()" />
    <CodexUsageDialog :model-value="dialog === 'codex'" :channel="current" @update:model-value="!$event && closeDialog()" />
    <InferenceStatusDialog
      :model-value="dialog === 'inference'"
      :channel="current"
      @sync-models="current && openDialog('fetchModels', current)"
      @test="current && openDialog('test', current)"
      @update:model-value="!$event && closeDialog()"
    />
    <UpstreamUpdateDialog :model-value="dialog === 'upstream'" :channel="current" @applied="onSaved" @update:model-value="!$event && closeDialog()" />
    <TagBatchEditDialog :model-value="dialog === 'tagBatch'" :tag="tagBatchTag" :group-options="groupOptions" @saved="onSaved" @update:model-value="!$event && closeDialog()" />
    <BatchSetTagDialog :model-value="dialog === 'batchTag'" :ids="[...selected]" @saved="onSaved" @update:model-value="!$event && closeDialog()" />

    <AppDialog :model-value="dialog === 'balanceDetail'" :title="`余额明细 · ${current?.name || ''}`" @update:model-value="!$event && closeDialog()">
      <BalanceDetails :detail="(current?.balance_detail as any) ?? null" :updated-time="current?.balance_updated_time" />
      <template #footer>
        <AppButton variant="outline" @click="closeDialog">关闭</AppButton>
      </template>
    </AppDialog>

    <AppDialog :model-value="dialog === 'balanceRaw'" title="余额查询原始响应" size="lg" @update:model-value="!$event && closeDialog()">
      <pre class="max-h-[50vh] overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/40 p-3 text-[11px]">{{ rawBalance }}</pre>
    </AppDialog>

    <AppDialog :model-value="dialog === 'delete'" title="删除渠道" description="删除后该渠道不再参与调度，且不可恢复。" @update:model-value="!$event && closeDialog()">
      <p class="text-sm">确认删除渠道 <span class="font-medium">{{ current?.name }}</span> 吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="closeDialog">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="remove">确认删除</AppButton>
      </template>
    </AppDialog>

    <AppDialog :model-value="dialog === 'batchDelete'" title="批量删除渠道" description="选中的渠道将被永久删除。" @update:model-value="!$event && closeDialog()">
      <p class="text-sm">确认删除选中的 {{ selectedCount }} 个渠道吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="closeDialog">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="batchRemove">确认删除</AppButton>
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
