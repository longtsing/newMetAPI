<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  Box,
  Eye,
  EyeOff,
  ListOrdered,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-vue-next'

import ModelSquareOrderDialog from '@/components/admin/ModelSquareOrderDialog.vue'
import PrefillGroupDialog from '@/components/admin/PrefillGroupDialog.vue'
import PriceSyncDialog from '@/components/admin/PriceSyncDialog.vue'
import ModelPricingDialog from '@/components/settings/model-pricing/ModelPricingDialog.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppDropdown from '@/components/ui/AppDropdown.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { copyText } from '@/lib/utils'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface BoundChannel {
  name: string
  type?: number
}

interface ModelItem {
  id: number
  model_name: string
  description?: string
  icon?: string
  tags?: string
  vendor_id?: number
  endpoints?: string
  supported_endpoints?: string[]
  status: number
  sync_official: number
  created_time?: number
  updated_time?: number
  name_rule?: number
  bound_channels?: BoundChannel[]
  enable_groups?: string[]
  matched_models?: string[]
  matched_count?: number
  square_state?: string
  has_metadata?: boolean
  configured_channel_count?: number
  tagsArray?: string[]
  capabilities?: string[]
  priceUnset?: boolean
}

interface VendorItem {
  id: number
  name: string
  description?: string
  icon?: string
  status: number
  model_count?: number
}

interface PricingItem {
  model_name: string
  model_ratio?: number
  completion_ratio?: number
  model_price?: number
  billing_mode?: string
  billing_expr?: string
  capabilities?: string[]
  tags?: string[]
}

const auth = useAuthStore()

const tab = ref('metadata')
const rows = ref<ModelItem[]>([])
const vendors = ref<VendorItem[]>([])
const pricing = ref<PricingItem[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const squareFilter = ref('')
const vendorFilter = ref('')
const syncFilter = ref('')
const capabilityFilter = ref('')
const selected = ref<Set<number>>(new Set())
const sortKey = ref('')
const sortOrder = ref<'asc' | 'desc'>('asc')

const editorOpen = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const modelForm = reactive({
  model_name: '',
  description: '',
  icon: '',
  vendor_id: '' as string,
  endpoints: '',
  tags: '',
  name_rule: 0,
  status: 1,
  sync_official: 0,
  enable_groups: [] as string[],
  quota_types: [] as number[],
})

const vendorEditorOpen = ref(false)
const editingVendorId = ref<number | null>(null)
const vendorForm = reactive({ name: '', description: '', icon: '', status: 1 })

const priceOpen = ref(false)
const priceModel = ref('')
const priceSyncOpen = ref(false)
const prefillOpen = ref(false)
const squareOrderOpen = ref(false)

const tabs = [
  { key: 'metadata', label: '元数据' },
  { key: 'vendors', label: '厂商' },
  { key: 'deployments', label: '部署' },
]

const statusTabs = [
  { label: '全部展示策略', value: '' },
  { label: '允许', value: 'enabled' },
  { label: '隐藏', value: 'disabled' },
]

const squareTabs = [
  { label: '全部广场状态', value: '' },
  { label: '可见', value: 'visible' },
  { label: '不可用', value: 'unavailable' },
  { label: '隐藏', value: 'hidden' },
  { label: '部分可用', value: 'partial' },
]

const syncTabs = [
  { label: '全部同步策略', value: '' },
  { label: '允许更新', value: '1' },
  { label: '禁止更新', value: '0' },
]

const nameRuleOptions = [
  { label: '精确匹配', value: 0 },
  { label: '前缀匹配', value: 1 },
  { label: '包含匹配', value: 2 },
  { label: '后缀匹配', value: 3 },
]

const columns: Column[] = [
  { key: 'select', label: '', width: '38px' },
  { key: 'model_name', label: '模型', width: '240px' },
  { key: 'square_state', label: '广场状态', width: '100px' },
  { key: 'vendor', label: '厂商', width: '120px', hideOnMobile: true },
  { key: 'tags', label: '标签 / 能力', width: '220px', hideOnMobile: true },
  { key: 'price', label: '价格', width: '150px' },
  { key: 'groups', label: '渠道 / 分组', width: '190px', hideOnMobile: true },
  { key: 'status', label: '展示策略', width: '90px' },
  { key: 'actions', label: '操作', width: '260px', align: 'right', sticky: true },
]

const vendorColumns: Column[] = [
  { key: 'name', label: '厂商' },
  { key: 'model_count', label: '模型数', width: '100px', align: 'right' },
  { key: 'description', label: '描述', hideOnMobile: true },
  { key: 'status', label: '状态', width: '90px' },
  { key: 'actions', label: '操作', width: '130px', align: 'right', sticky: true },
]

const deploymentColumns: Column[] = [
  { key: 'model_name', label: '模型' },
  { key: 'channel', label: '渠道' },
  { key: 'type', label: '渠道类型', width: '120px' },
  { key: 'group', label: '可用分组', hideOnMobile: true },
  { key: 'status', label: '同步', width: '100px' },
]

const vendorMap = computed(() => new Map(vendors.value.map((item) => [item.id, item.name])))
const pricingMap = computed(() => new Map(pricing.value.map((item) => [item.model_name, item])))
const vendorOptions = computed(() => [
  { label: '全部厂商', value: '' },
  ...vendors.value.map((item) => ({ label: item.name, value: String(item.id) })),
])
const groupOptions = computed(() => {
  const set = new Set<string>()
  rows.value.forEach((row) => (row.enable_groups ?? []).forEach((item) => set.add(item)))
  pricing.value.forEach((item) => (item as PricingItem & { enable_groups?: string[] }).enable_groups?.forEach((g) => set.add(g)))
  return [...set].sort()
})
const capabilityOptions = computed(() => {
  const set = new Set<string>()
  pricing.value.forEach((item) => (item.capabilities ?? []).forEach((value) => set.add(value)))
  return [...set].sort()
})
const selectedCount = computed(() => selected.value.size)
const allSelected = computed(() => rows.value.length > 0 && rows.value.every((row) => selected.value.has(row.id)))

const deployments = computed(() =>
  rows.value.flatMap((model) =>
    (model.bound_channels?.length ? model.bound_channels : [{ name: '未绑定渠道', type: undefined }]).map((channel, index) => ({
      id: `${model.id}-${index}`,
      model_name: model.model_name,
      channel: channel.name,
      type: channel.type === undefined ? '—' : String(channel.type),
      group: (model.enable_groups ?? []).join(', ') || 'default',
      status: model.sync_official === 1 ? '自动更新' : '手动维护',
    }))
  )
)

function toggleSelect(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function toggleSelectAll() {
  selected.value = allSelected.value ? new Set() : new Set(rows.value.map((row) => row.id))
}

function changeSort(key: string) {
  if (sortKey.value === key) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else {
    sortKey.value = key
    sortOrder.value = 'asc'
  }
}

function statusOf(row: ModelItem): number {
  return row.status ?? 0
}

function squareBadge(row: ModelItem) {
  const state = row.square_state ?? (statusOf(row) === 1 ? 'visible' : 'hidden')
  if (state === 'visible') return { text: '可见', variant: 'success' as const }
  if (state === 'partial') return { text: '部分', variant: 'warning' as const }
  if (state === 'unavailable') return { text: '不可用', variant: 'danger' as const }
  return { text: '隐藏', variant: 'secondary' as const }
}

function priceText(row: ModelItem) {
  const item = pricingMap.value.get(row.model_name)
  if (!item || row.priceUnset) return '未设置'
  if (item.billing_mode === 'tiered_expr') return '动态计费'
  if (item.model_price !== undefined) {
    return `${formatBillingCurrencyFromUSD(Number(item.model_price), { digitsLarge: 4, digitsSmall: 4, abbreviate: false })} / 次`
  }
  return `×${Number(item.model_ratio ?? 0).toFixed(2)}`
}

async function loadPricing() {
  try {
    const res = await api.get<{ success?: boolean; data?: PricingItem[] }>('/api/pricing', undefined, {
      skipAuthHandler: true,
    })
    pricing.value = Array.isArray(res.data) ? res.data : []
  } catch {
    pricing.value = []
  }
}

async function loadVendors() {
  try {
    const res = await api.get<{ success?: boolean; data?: VendorItem[] | { items?: VendorItem[] } }>('/api/vendors/', {
      p: 1,
      page_size: 1000,
    })
    vendors.value = Array.isArray(res.data) ? res.data : (res.data?.items ?? [])
  } catch (error) {
    toastFromError(error, '加载厂商失败')
  }
}

async function load() {
  loading.value = true
  try {
    const params: Record<string, string | number | boolean> = {
      include_channel_models: true,
      p: page.value,
      page_size: pageSize.value,
    }
    if (statusFilter.value) params.status = statusFilter.value
    if (squareFilter.value) params.square_state = squareFilter.value
    if (vendorFilter.value) params.vendor = vendorFilter.value
    if (syncFilter.value) params.sync_official = syncFilter.value

    const res = keyword.value.trim()
      ? await api.get<{ success?: boolean; data?: { items?: ModelItem[]; total?: number } }>('/api/models/search', {
          ...params,
          keyword: keyword.value.trim(),
        })
      : await api.get<{ success?: boolean; data?: { items?: ModelItem[]; total?: number } }>('/api/models/', params)

    let list = res.data?.items ?? []
    if (capabilityFilter.value) {
      list = list.filter((row) => pricingMap.value.get(row.model_name)?.capabilities?.includes(capabilityFilter.value))
    }
    list = list.map((row) => {
      const price = pricingMap.value.get(row.model_name)
      return {
        ...row,
        tagsArray: (row.tags ?? price?.tags?.join(',') ?? '').split(',').map((tag) => tag.trim()).filter(Boolean),
        capabilities: price?.capabilities ?? [],
        priceUnset: !price || !Number.isFinite(Number(price.model_ratio)) || Number.isNaN(Number(price.model_ratio)),
      }
    })
    rows.value = list
    total.value = res.data?.total ?? list.length
    selected.value = new Set()
  } catch (error) {
    rows.value = []
    total.value = 0
    toastFromError(error, '加载模型目录失败')
  } finally {
    loading.value = false
  }
}

function resetModelForm() {
  Object.assign(modelForm, {
    model_name: '',
    description: '',
    icon: '',
    vendor_id: '',
    endpoints: '',
    tags: '',
    name_rule: 0,
    status: 1,
    sync_official: 0,
    enable_groups: [],
    quota_types: [],
  })
}

function openCreate() {
  resetModelForm()
  editingId.value = null
  editorOpen.value = true
}

function openEdit(row: ModelItem) {
  Object.assign(modelForm, {
    model_name: row.model_name,
    description: row.description ?? '',
    icon: row.icon ?? '',
    vendor_id: row.vendor_id ? String(row.vendor_id) : '',
    endpoints: row.endpoints ?? '',
    tags: row.tags ?? '',
    name_rule: row.name_rule ?? 0,
    status: row.status ?? 1,
    sync_official: row.sync_official ?? 0,
    enable_groups: [...(row.enable_groups ?? [])],
    quota_types: [...(row as ModelItem & { quota_types?: number[] }).quota_types ?? []],
  })
  editingId.value = row.id
  editorOpen.value = true
}

async function saveModel() {
  if (!modelForm.model_name.trim()) {
    toast.error('请填写模型名称')
    return
  }
  saving.value = true
  try {
    const payload: Record<string, unknown> = {
      model_name: modelForm.model_name.trim(),
      description: modelForm.description,
      icon: modelForm.icon,
      vendor_id: modelForm.vendor_id ? Number(modelForm.vendor_id) : 0,
      endpoints: modelForm.endpoints,
      tags: modelForm.tags,
      name_rule: Number(modelForm.name_rule),
      status: Number(modelForm.status),
      sync_official: Number(modelForm.sync_official),
      enable_groups: modelForm.enable_groups,
      quota_types: modelForm.quota_types,
    }
    if (editingId.value !== null) await api.put('/api/models/', { ...payload, id: editingId.value })
    else await api.post('/api/models/', payload)
    toast.success(editingId.value === null ? '模型已创建' : '模型已保存')
    editorOpen.value = false
    await Promise.all([load(), loadVendors()])
  } catch (error) {
    toastFromError(error, '保存模型失败')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row: ModelItem, status: number) {
  try {
    await api.put('/api/models/?status_only=true', { id: row.id, status })
    row.status = status
    toast.success(status === 1 ? '已允许在模型广场展示' : '已从模型广场隐藏')
  } catch (error) {
    toastFromError(error, '状态切换失败')
  }
}

async function removeModel(row: ModelItem) {
  if (!window.confirm(`删除模型资料“${row.model_name}”？已有定价和渠道配置将保留。`)) return
  try {
    await api.delete(`/api/models/${row.id}?remove_from_channels=false&remove_pricing=false`)
    toast.success('模型已删除')
    await load()
  } catch (error) {
    toastFromError(error, '删除模型失败')
  }
}

async function batchSetStatus(status: number) {
  if (!selectedCount.value) return
  const results = await Promise.allSettled(
    [...selected.value].map((id) => api.put('/api/models/?status_only=true', { id, status }))
  )
  const ok = results.filter((item) => item.status === 'fulfilled').length
  toast.success(status === 1 ? `已允许 ${ok} 个模型在模型广场展示` : `已隐藏 ${ok} 个模型`)
  await load()
}

async function batchDelete() {
  if (!selectedCount.value) return
  try {
    const res = await api.post<{ success?: boolean; data?: number }>('/api/models/delete', {
      model_ids: [...selected.value],
      remove_from_channels: false,
      remove_pricing: false,
    })
    toast.success(`已删除 ${res.data ?? selectedCount.value} 个模型`)
    await load()
  } catch (error) {
    toastFromError(error, '批量删除失败')
  }
}

async function copyNames(ids?: number[]) {
  const list = rows.value.filter((row) => (ids ? ids.includes(row.id) : selected.value.has(row.id)))
  const ok = await copyText(list.map((row) => row.model_name).join('\n'))
  toast[ok ? 'success' : 'error'](ok ? '模型名称已复制' : '复制失败')
}

function resetVendorForm() {
  Object.assign(vendorForm, { name: '', description: '', icon: '', status: 1 })
  editingVendorId.value = null
}

function openVendorCreate() {
  resetVendorForm()
  vendorEditorOpen.value = true
}

function openVendorEdit(row: VendorItem) {
  Object.assign(vendorForm, {
    name: row.name,
    description: row.description ?? '',
    icon: row.icon ?? '',
    status: row.status ?? 1,
  })
  editingVendorId.value = row.id
  vendorEditorOpen.value = true
}

async function saveVendor() {
  if (!vendorForm.name.trim()) {
    toast.error('请填写厂商名称')
    return
  }
  saving.value = true
  try {
    const payload = { ...vendorForm, name: vendorForm.name.trim(), status: Number(vendorForm.status) }
    if (editingVendorId.value !== null) await api.put('/api/vendors/', { ...payload, id: editingVendorId.value })
    else await api.post('/api/vendors/', payload)
    toast.success('厂商已保存')
    vendorEditorOpen.value = false
    await loadVendors()
  } catch (error) {
    toastFromError(error, '保存厂商失败')
  } finally {
    saving.value = false
  }
}

async function removeVendor(row: VendorItem) {
  try {
    await api.delete(`/api/vendors/${row.id}`)
    toast.success('厂商已删除')
    await loadVendors()
  } catch (error) {
    toastFromError(error, '删除厂商失败')
  }
}

function openPrice(modelName: string) {
  priceModel.value = modelName
  priceOpen.value = true
}

function onPricingSaved() {
  void Promise.all([load(), loadPricing()])
}

onMounted(async () => {
  await Promise.all([loadPricing(), loadVendors()])
  await load()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="模型" description="模型元数据、厂商、部署与定价管理" :icon="Box">
      <template #actions>
        <AppButton size="sm" variant="outline" @click="squareOrderOpen = true">
          <ListOrdered class="size-3.5" /> 广场排序
        </AppButton>
        <AppButton size="sm" variant="outline" @click="prefillOpen = true">预填分组</AppButton>
        <AppButton size="sm" variant="outline" @click="priceSyncOpen = true">价格同步</AppButton>
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">
          <RefreshCw class="size-3.5" /> 刷新
        </AppButton>
        <AppButton v-if="tab === 'vendors'" size="sm" @click="openVendorCreate">
          <Plus class="size-3.5" /> 新增厂商
        </AppButton>
        <AppButton v-else size="sm" @click="openCreate">
          <Plus class="size-3.5" /> 新增模型
        </AppButton>
      </template>
    </PageHeader>

    <AppTabs v-model="tab" :items="tabs" />

    <template v-if="tab === 'metadata'">
      <div class="card-surface p-0">
        <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <div class="relative w-56">
            <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <AppInput v-model="keyword" size="sm" placeholder="搜索模型名称" class="pl-8" @keyup.enter="load" />
          </div>
          <div class="w-32"><AppSelect v-model="statusFilter" size="sm" :options="statusTabs.map((i) => ({ label: i.label, value: i.value }))" /></div>
          <div class="w-36"><AppSelect v-model="squareFilter" size="sm" :options="squareTabs.map((i) => ({ label: i.label, value: i.value }))" /></div>
          <div class="w-36"><AppSelect v-model="vendorFilter" size="sm" :options="vendorOptions" /></div>
          <div class="w-36"><AppSelect v-model="syncFilter" size="sm" :options="syncTabs.map((i) => ({ label: i.label, value: i.value }))" /></div>
          <div class="w-32">
            <AppSelect
              v-model="capabilityFilter"
              size="sm"
              :options="[{ label: '全部能力', value: '' }, ...capabilityOptions.map((item) => ({ label: item, value: item }))]"
            />
          </div>
        </div>

        <div v-if="selectedCount" class="flex flex-wrap items-center gap-2 border-b border-border bg-accent/30 px-4 py-2">
          <span class="text-xs text-muted-foreground">已选 {{ selectedCount }} 项</span>
          <AppButton size="sm" variant="outline" @click="batchSetStatus(1)">批量允许展示</AppButton>
          <AppButton size="sm" variant="outline" @click="batchSetStatus(0)">批量隐藏</AppButton>
          <AppButton size="sm" variant="outline" @click="copyNames()">复制名称</AppButton>
          <AppButton size="sm" variant="destructive" @click="batchDelete">批量删除</AppButton>
        </div>

        <div class="px-2 pb-2 sm:px-3">
          <DataTable
            :columns="columns"
            :rows="rows as unknown as Record<string, unknown>[]"
            :loading="loading"
            :sortable="['model_name', 'status']"
            :sort-key="sortKey"
            :sort-order="sortOrder"
            row-key="id"
            min-width="1080px"
            empty-title="没有匹配的模型"
            @sort="changeSort"
          >
            <template #cell-select="{ row }">
              <input type="checkbox" :checked="selected.has(row.id)" @change="toggleSelect(row.id)" />
            </template>
            <template #cell-model_name="{ row }">
              <div class="flex min-w-0 items-center gap-2">
                <img v-if="row.icon" :src="row.icon" class="size-6 rounded" alt="" />
                <div class="min-w-0">
                  <p class="truncate font-medium">{{ row.model_name }}</p>
                  <p v-if="row.description" class="truncate text-[11px] text-muted-foreground">{{ row.description }}</p>
                </div>
              </div>
            </template>
            <template #cell-square_state="{ row }">
              <AppBadge :variant="squareBadge(row).variant">{{ squareBadge(row).text }}</AppBadge>
            </template>
            <template #cell-vendor="{ row }">
              <span class="text-muted-foreground">{{ vendorMap.get(row.vendor_id) ?? '通用' }}</span>
            </template>
            <template #cell-tags="{ row }">
              <div class="flex flex-wrap gap-1">
                <AppBadge v-for="tag in ((row.tagsArray as string[]) ?? []).slice(0, 3)" :key="tag" variant="outline">{{ tag }}</AppBadge>
                <AppBadge v-for="cap in ((row.capabilities as string[]) ?? []).filter((c) => ['tools', 'function_calling', 'web_search'].includes(c)).slice(0, 2)" :key="cap" variant="secondary">
                  {{ cap === 'tools' ? '工具' : cap === 'function_calling' ? '函数调用' : '联网' }}
                </AppBadge>
              </div>
            </template>
            <template #cell-price="{ row }">
              <button class="text-left font-mono text-xs hover:text-primary" @click="openPrice(row.model_name)">
                {{ priceText(row) }}
              </button>
            </template>
            <template #cell-groups="{ row }">
              <div class="flex flex-wrap gap-1">
                <AppBadge v-for="channel in ((row.bound_channels as BoundChannel[]) ?? []).slice(0, 2)" :key="channel.name" variant="outline">{{ channel.name }}</AppBadge>
                <AppBadge v-for="group in ((row.enable_groups as string[]) ?? []).slice(0, 2)" :key="group" variant="secondary">{{ group }}</AppBadge>
              </div>
            </template>
            <template #cell-status="{ row }">
              <AppBadge
                :variant="statusOf(row) === 1 ? 'success' : 'secondary'"
                :title="statusOf(row) === 1 ? '允许在有可用渠道且用户有分组权限时展示于模型广场' : '不在模型广场展示，不影响 API 调用'"
              >
                {{ statusOf(row) === 1 ? '允许' : '隐藏' }}
              </AppBadge>
            </template>
            <template #cell-actions="{ row }">
              <div class="flex justify-end gap-1">
                <AppButton variant="ghost" size="sm" @click="openEdit(row)">
                  {{ row.id > 0 ? '编辑' : '补充资料' }}
                </AppButton>
                <AppButton v-if="auth.isRoot" variant="ghost" size="sm" @click="openPrice(row.model_name)">
                  定价
                </AppButton>
                <AppDropdown width="180px">
                  <template #trigger>
                    <AppButton variant="ghost" size="sm" title="更多操作">···</AppButton>
                  </template>
                  <template #content>
                    <button
                      class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-accent"
                      @click="toggleStatus(row, statusOf(row) === 1 ? 0 : 1)"
                    >
                      <EyeOff v-if="statusOf(row) === 1" class="size-3.5" />
                      <Eye v-else class="size-3.5" />
                      {{ statusOf(row) === 1 ? '从模型广场隐藏' : '在模型广场展示' }}
                    </button>
                    <button
                      class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-destructive hover:bg-destructive/10"
                      @click="removeModel(row)"
                    >
                      <Trash2 class="size-3.5" /> 删除
                    </button>
                  </template>
                </AppDropdown>
              </div>
            </template>
          </DataTable>
        </div>

        <div class="flex items-center justify-between border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <span>共 {{ total }} 个模型</span>
          <div class="flex items-center gap-2">
            <AppButton size="sm" variant="outline" :disabled="page <= 1" @click="page--; load()">上一页</AppButton>
            <span>{{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span>
            <AppButton size="sm" variant="outline" :disabled="page * pageSize >= total" @click="page++; load()">下一页</AppButton>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'vendors'">
      <div class="card-surface px-2 pb-2 sm:px-3">
        <DataTable
          :columns="vendorColumns"
          :rows="vendors as unknown as Record<string, unknown>[]"
          row-key="id"
          min-width="700px"
          empty-title="暂无厂商"
        >
          <template #cell-name="{ row }">
            <div class="flex items-center gap-2">
              <img v-if="row.icon" :src="row.icon" class="size-6 rounded" alt="" />
              <span class="font-medium">{{ row.name }}</span>
            </div>
          </template>
          <template #cell-status="{ row }">
            <AppBadge :variant="row.status === 1 ? 'success' : 'secondary'">{{ row.status === 1 ? '启用' : '停用' }}</AppBadge>
          </template>
          <template #cell-actions="{ row }">
            <div class="flex justify-end gap-1">
              <AppButton variant="ghost" size="sm" @click="openVendorEdit(row)"><Pencil class="size-3.5" /></AppButton>
              <AppButton variant="ghost" size="sm" @click="removeVendor(row)"><Trash2 class="size-3.5" /></AppButton>
            </div>
          </template>
        </DataTable>
      </div>
    </template>

    <template v-else>
      <div class="card-surface px-2 pb-2 sm:px-3">
        <DataTable
          :columns="deploymentColumns"
          :rows="deployments"
          row-key="id"
          min-width="760px"
          empty-title="暂无渠道部署"
        >
          <template #cell-status="{ row }">
            <AppBadge variant="outline">{{ row.status }}</AppBadge>
          </template>
        </DataTable>
      </div>
    </template>

    <AppDialog v-model="editorOpen" :title="editingId === null ? '新增模型' : '编辑模型'" size="lg">
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">模型名称</span>
          <input v-model="modelForm.model_name" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">厂商</span>
          <select v-model="modelForm.vendor_id" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="">通用</option>
            <option v-for="vendor in vendors" :key="vendor.id" :value="String(vendor.id)">{{ vendor.name }}</option>
          </select>
        </label>
        <label class="block sm:col-span-2">
          <span class="mb-1.5 block text-xs font-medium">描述</span>
          <input v-model="modelForm.description" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">图标 URL</span>
          <input v-model="modelForm.icon" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">端点</span>
          <input v-model="modelForm.endpoints" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">标签（逗号分隔）</span>
          <input v-model="modelForm.tags" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">名称匹配规则</span>
          <select v-model.number="modelForm.name_rule" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option v-for="option in nameRuleOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">可用分组</span>
          <select v-model="modelForm.enable_groups" multiple class="h-24 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm">
            <option v-for="group in groupOptions" :key="group" :value="group">{{ group }}</option>
          </select>
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">计费类型</span>
          <select v-model="modelForm.quota_types" multiple class="h-24 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm">
            <option :value="0">按 token</option>
            <option :value="1">按次</option>
          </select>
        </label>
        <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <div>
            <p class="text-sm font-medium">广场展示</p>
            <p class="text-xs text-muted-foreground">允许在有可用渠道且用户有分组权限时展示，不改变 API 访问</p>
          </div>
          <AppSwitch :model-value="modelForm.status === 1" @update:model-value="modelForm.status = $event ? 1 : 0" />
        </div>
        <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <div><p class="text-sm font-medium">允许同步更新</p><p class="text-xs text-muted-foreground">跟随上游元数据同步</p></div>
          <AppSwitch :model-value="modelForm.sync_official === 1" @update:model-value="modelForm.sync_official = $event ? 1 : 0" />
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="editorOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="saveModel">保存</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="vendorEditorOpen" :title="editingVendorId === null ? '新增厂商' : '编辑厂商'" size="md">
      <div class="space-y-4">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">名称</span>
          <input v-model="vendorForm.name" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">图标 URL</span>
          <input v-model="vendorForm.icon" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">描述</span>
          <input v-model="vendorForm.description" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <span class="text-sm font-medium">启用</span>
          <AppSwitch :model-value="vendorForm.status === 1" @update:model-value="vendorForm.status = $event ? 1 : 0" />
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="vendorEditorOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="saveVendor">保存</AppButton>
      </template>
    </AppDialog>

    <PriceSyncDialog v-model="priceSyncOpen" @saved="load" />
    <PrefillGroupDialog v-model="prefillOpen" />
    <ModelSquareOrderDialog v-model="squareOrderOpen" />

    <ModelPricingDialog
      v-model="priceOpen"
      :model-name="priceModel"
      @saved="onPricingSaved"
    />
  </div>
</template>
