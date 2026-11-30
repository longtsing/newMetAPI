<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Copy, Download, Pencil, Plus, RefreshCw, Ticket, Trash2 } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatLocalCurrencyAmount, parseQuotaFromDisplay, quotaUnitsToDisplay } from '@/lib/currency'
import { formatDateTime, formatQuota } from '@/lib/format'
import { copyText } from '@/lib/utils'
import { toast, toastFromError } from '@/lib/toast'

interface CodeItem {
  id: number
  name: string
  status: number
  quota: number
  key?: string
  created_time?: number
  redeemed_time?: number
  expired_time?: number
}

const rows = ref<CodeItem[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const selected = ref<Set<number>>(new Set())

const createOpen = ref(false)
const saving = ref(false)
const form = ref({ name: '', amount: '1.00', count: '10', expiryDays: '0' })
const created = ref<{ keys: string[]; name: string; quota: string } | null>(null)
const exportOpen = ref(false)
const exportFormat = ref<'txt' | 'md'>('txt')
const exportIncludeName = ref(true)
const exportIncludeQuota = ref(true)

const editOpen = ref(false)
const editing = ref<CodeItem | null>(null)
const editForm = reactive({ name: '', amount: '1.00', expiryDays: '0' })

const deleteOpen = ref(false)
const deleting = ref<CodeItem | null>(null)
const batchDeleteOpen = ref(false)
const invalidOpen = ref(false)
const removing = ref(false)

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '未使用', value: '1' },
  { label: '已禁用', value: '2' },
  { label: '已使用', value: '3' },
  { label: '已过期', value: 'expired' },
]

const columns: Column[] = [
  { key: 'select', label: '', width: '38px' },
  { key: 'name', label: '名称', width: '200px' },
  { key: 'key', label: '兑换码', width: '200px', hideOnMobile: true },
  { key: 'quota', label: '面额', align: 'right', width: '120px' },
  { key: 'status', label: '状态', align: 'center', width: '110px' },
  { key: 'created_time', label: '创建时间', width: '160px', hideOnMobile: true },
  { key: 'redeemed_time', label: '兑换时间', width: '160px', hideOnMobile: true },
  { key: 'actions', label: '操作', align: 'right', width: '120px', sticky: true },
]

const selectedCount = computed(() => selected.value.size)

function expired(row: CodeItem): boolean {
  return !!row.expired_time && row.expired_time > 0 && row.expired_time * 1000 < Date.now()
}

function statusOf(row: CodeItem): number | 'expired' {
  if (expired(row)) return 'expired'
  return row.status
}

function statusMeta(status: number | 'expired') {
  if (status === 1) return { text: '未使用', variant: 'success' as const }
  if (status === 2) return { text: '已禁用', variant: 'warning' as const }
  if (status === 3) return { text: '已使用', variant: 'secondary' as const }
  return { text: '已过期', variant: 'outline' as const }
}

async function load() {
  loading.value = true
  try {
    const hasSearch = !!(keyword.value.trim() || statusFilter.value)
    const params: Record<string, string | number> = { p: page.value, page_size: pageSize.value }
    if (keyword.value.trim()) params.keyword = keyword.value.trim()
    if (statusFilter.value) params.status = statusFilter.value
    const res = await api.get<{
      success?: boolean
      data?: CodeItem[] | { items?: CodeItem[]; total?: number }
    }>(hasSearch ? '/api/redemption/search' : '/api/redemption/', params)
    const payload = res.data
    if (Array.isArray(payload)) {
      rows.value = payload
      total.value = payload.length
    } else {
      rows.value = payload?.items ?? []
      total.value = payload?.total ?? rows.value.length
    }
    selected.value = new Set()
  } catch (error) {
    toastFromError(error, '加载兑换码失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function toggleSelect(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function toggleSelectAll() {
  selected.value = selectedCount.value === rows.value.length ? new Set() : new Set(rows.value.map((row) => row.id))
}

async function copySelected() {
  const list = rows.value.filter((row) => selected.value.has(row.id))
  const ok = await copyText(list.map((row) => `${row.name}\t${row.key ?? ''}`).join('\n'))
  toast[ok ? 'success' : 'error'](ok ? '兑换码已复制' : '复制失败')
}

async function create() {
  if (!form.value.name.trim()) {
    toast.error('请填写批次名称')
    return
  }
  saving.value = true
  try {
    const res = await api.post<{ success?: boolean; data?: string[] }>('/api/redemption/', {
      name: form.value.name.trim(),
      quota: parseQuotaFromDisplay(Number(form.value.amount || 0)),
      count: Number(form.value.count || 1),
      expired_time:
        form.value.expiryDays === '0' ? 0 : Math.floor(Date.now() / 1000) + Number(form.value.expiryDays) * 86400,
    })
    const keys = res.data ?? []
    created.value = {
      keys,
      name: form.value.name.trim(),
      quota: String(parseQuotaFromDisplay(Number(form.value.amount || 0))),
    }
    createOpen.value = false
    if (keys.length) exportOpen.value = true
    else toast.success('兑换码已生成')
    await load()
  } catch (error) {
    toastFromError(error, '生成失败')
  } finally {
    saving.value = false
  }
}

function cleanText(value: string): string {
  return value.replace(/[\t\r\n]/g, ' ').trim()
}

function escapeMarkdown(value: string): string {
  return value.replace(/[&`*_[\]|<>]/g, '\\$&')
}

const exportContent = computed(() => {
  if (!created.value) return ''
  const lines = created.value.keys.map((key, index) => {
    const name = exportIncludeName.value ? `${created.value?.name}-${index + 1}` : ''
    const amount = exportIncludeQuota.value ? formatQuota(Number(created.value?.quota ?? 0)) : ''
    if (exportFormat.value === 'md') {
      return `| ${escapeMarkdown(name)} | ${escapeMarkdown(cleanText(key))} | ${escapeMarkdown(amount)} |`
    }
    return [name, cleanText(key), amount].filter(Boolean).join('\t')
  })
  if (exportFormat.value === 'md') {
    return ['| 名称 | 兑换码 | 面额 |', '| --- | --- | --- |', ...lines].join('\n')
  }
  return lines.join('\n')
})

function downloadExport() {
  if (!created.value) return
  const blob = new Blob([exportContent.value], {
    type: exportFormat.value === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `redemption-codes-${Date.now()}.${exportFormat.value}`
  link.click()
  URL.revokeObjectURL(url)
}

async function copyExport() {
  const ok = await copyText(exportContent.value)
  toast[ok ? 'success' : 'error'](ok ? '兑换码已复制' : '复制失败')
}

async function toggle(row: CodeItem) {
  const next = row.status === 1 ? 2 : 1
  try {
    await api.put('/api/redemption/?status_only=true', { id: row.id, status: next })
    row.status = next
    toast.success(next === 1 ? '已启用' : '已禁用')
  } catch (error) {
    toastFromError(error, '状态切换失败')
  }
}

async function openEdit(row: CodeItem) {
  try {
    const res = await api.get<{ success?: boolean; data?: CodeItem }>(`/api/redemption/${row.id}`)
    const item = res.data ?? row
    Object.assign(editForm, {
      name: item.name,
      amount: String(quotaUnitsToDisplay(Number(item.quota ?? 0))),
      expiryDays: item.expired_time && item.expired_time > 0
        ? String(Math.max(1, Math.ceil((item.expired_time * 1000 - Date.now()) / 86400_000)))
        : '0',
    })
    editing.value = item
    editOpen.value = true
  } catch (error) {
    toastFromError(error, '加载兑换码详情失败')
  }
}

async function saveEdit() {
  if (!editing.value) return
  saving.value = true
  try {
    await api.put('/api/redemption/', {
      id: editing.value.id,
      name: editForm.name.trim(),
      quota: parseQuotaFromDisplay(Number(editForm.amount || 0)),
      expired_time: editForm.expiryDays === '0' ? 0 : Math.floor(Date.now() / 1000) + Number(editForm.expiryDays) * 86400,
    })
    toast.success('兑换码已保存')
    editOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '保存失败')
  } finally {
    saving.value = false
  }
}

function confirmDelete(row: CodeItem) {
  deleting.value = row
  deleteOpen.value = true
}

async function remove() {
  if (!deleting.value) return
  removing.value = true
  try {
    await api.delete(`/api/redemption/${deleting.value.id}/`)
    toast.success('兑换码已删除')
    deleteOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '删除失败')
  } finally {
    removing.value = false
  }
}

async function batchDelete() {
  if (!selectedCount.value) return
  removing.value = true
  try {
    const res = await api.post<{ success?: boolean; data?: number }>('/api/redemption/batch', {
      ids: [...selected.value],
    })
    toast.success(`已删除 ${res.data ?? selectedCount.value} 条`)
    batchDeleteOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '批量删除失败')
  } finally {
    removing.value = false
  }
}

async function cleanInvalid() {
  removing.value = true
  try {
    const res = await api.delete<{ success?: boolean; data?: number }>('/api/redemption/invalid')
    toast.success(`已清理 ${res.data ?? 0} 条无效兑换码`)
    invalidOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '清理失败')
  } finally {
    removing.value = false
  }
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

let searchTimer: number | undefined
function scheduleSearch() {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 400)
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="兑换码" description="生成、筛选、导出与管理额度兑换码" :icon="Ticket">
      <template #actions>
        <AppButton size="sm" variant="outline" @click="invalidOpen = true">清理无效</AppButton>
        <AppButton size="sm" variant="outline" @click="load"><RefreshCw class="size-3.5" /> 刷新</AppButton>
        <AppButton size="sm" @click="createOpen = true"><Plus class="size-3.5" /> 生成兑换码</AppButton>
      </template>
    </PageHeader>

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div class="relative w-56">
          <input
            v-model="keyword"
            type="search"
            placeholder="搜索名称或兑换码"
            class="w-full rounded-lg border border-border bg-background py-1.5 pr-3 pl-3 text-sm outline-none focus:ring-2 focus:ring-ring/30"
            @input="scheduleSearch"
          />
        </div>
        <div class="w-36">
          <AppSelect v-model="statusFilter" :options="statusOptions" size="sm" @update:model-value="page = 1; load()" />
        </div>
        <div v-if="selectedCount" class="ml-auto flex items-center gap-2">
          <span class="text-xs text-muted-foreground">已选 {{ selectedCount }}</span>
          <AppButton size="sm" variant="outline" @click="copySelected"><Copy class="size-3.5" /> 复制</AppButton>
          <AppButton size="sm" variant="destructive" @click="batchDeleteOpen = true">批量删除</AppButton>
        </div>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="rows as unknown as Record<string, unknown>[]"
          :loading="loading"
          row-key="id"
          empty-title="还没有兑换码"
          min-width="1100px"
        >
          <template #cell-select="{ row }">
            <input type="checkbox" :checked="selected.has(row.id)" @change="toggleSelect(row.id)" />
          </template>
          <template #cell-name="{ row }">
            <span class="text-sm font-medium">{{ row.name }}</span>
          </template>
          <template #cell-key="{ row }">
            <span class="font-mono text-xs text-muted-foreground">{{ row.key || '—' }}</span>
          </template>
          <template #cell-quota="{ row }">
            <span class="tabular-nums">{{ formatQuota(row.quota) }}</span>
          </template>
          <template #cell-status="{ row }">
            <div class="flex flex-col items-center gap-1">
              <AppBadge :variant="statusMeta(statusOf(row as CodeItem)).variant">
                {{ statusMeta(statusOf(row as CodeItem)).text }}
              </AppBadge>
              <AppSwitch
                v-if="row.status === 1 || row.status === 2"
                :model-value="row.status === 1"
                @update:model-value="toggle(row as CodeItem)"
              />
            </div>
          </template>
          <template #cell-created_time="{ row }">
            <span class="text-xs text-muted-foreground">{{ formatDateTime(row.created_time) }}</span>
          </template>
          <template #cell-redeemed_time="{ row }">
            <span class="text-xs text-muted-foreground">{{ row.redeemed_time ? formatDateTime(row.redeemed_time) : '—' }}</span>
          </template>
          <template #cell-actions="{ row }">
            <div class="flex justify-end gap-1">
              <AppButton variant="ghost" size="icon" title="编辑" @click="openEdit(row as CodeItem)">
                <Pencil class="size-3.5" />
              </AppButton>
              <AppButton variant="ghost" size="icon" title="删除" @click="confirmDelete(row as CodeItem)">
                <Trash2 class="size-3.5 text-destructive" />
              </AppButton>
            </div>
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

    <AppDialog v-model="createOpen" title="生成兑换码" description="一次可生成多条同面额兑换码">
      <div class="space-y-4">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">批次名称</label>
          <AppInput v-model="form.name" placeholder="例如：11 月活动赠送" />
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">面额</label>
            <AppInput v-model="form.amount" placeholder="1.00" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">数量</label>
            <AppInput v-model="form.count" placeholder="10" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">有效期（天）</label>
            <AppInput v-model="form.expiryDays" placeholder="0 表示永久" />
          </div>
        </div>
        <p class="text-[11px] text-muted-foreground">
          预计生成 {{ form.count || 0 }} 条，总面额 {{ formatLocalCurrencyAmount(Number(form.amount || 0) * Number(form.count || 0)) }}。
        </p>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="createOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="create">生成</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="exportOpen" title="导出兑换码" :description="`共生成 ${created?.keys.length ?? 0} 条兑换码`" size="lg">
      <div class="space-y-3">
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <label class="flex items-center gap-1.5"><input v-model="exportFormat" type="radio" value="txt" /> TXT</label>
          <label class="flex items-center gap-1.5"><input v-model="exportFormat" type="radio" value="md" /> Markdown</label>
          <label class="flex items-center gap-1.5"><input v-model="exportIncludeName" type="checkbox" /> 包含名称</label>
          <label class="flex items-center gap-1.5"><input v-model="exportIncludeQuota" type="checkbox" /> 包含面额</label>
        </div>
        <textarea :value="exportContent" readonly rows="12" class="w-full rounded-lg border border-border bg-muted/30 p-3 font-mono text-xs" />
      </div>
      <template #footer>
        <AppButton variant="outline" @click="copyExport"><Copy class="size-3.5" /> 复制</AppButton>
        <AppButton @click="downloadExport"><Download class="size-3.5" /> 下载</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="editOpen" title="编辑兑换码" size="md">
      <div class="space-y-4">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">名称</span>
          <input v-model="editForm.name" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="mb-1.5 block text-xs font-medium">面额</span>
            <input v-model="editForm.amount" type="number" step="any" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-medium">有效期（天）</span>
            <input v-model="editForm.expiryDays" type="number" min="0" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="editOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="saveEdit">保存</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="deleteOpen" title="删除兑换码" size="sm">
      <p class="text-sm text-muted-foreground">确认删除批次 <span class="font-medium">{{ deleting?.name }}</span> 吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="deleteOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="remove">确认删除</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="batchDeleteOpen" title="批量删除兑换码" size="sm">
      <p class="text-sm text-muted-foreground">确认删除选中的 {{ selectedCount }} 条兑换码吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="batchDeleteOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="batchDelete">确认删除</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="invalidOpen" title="清理无效兑换码" size="sm">
      <p class="text-sm text-muted-foreground">将删除已使用、已禁用与已过期的兑换码记录。</p>
      <template #footer>
        <AppButton variant="outline" @click="invalidOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="cleanInvalid">确认清理</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
