<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { CreditCard, Info, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api, type ApiResponse } from '@/lib/api'
import { formatDate, formatDateTime, formatQuota } from '@/lib/format'
import { parseQuotaFromDisplay, quotaUnitsToDisplay } from '@/lib/currency'
import { toast, toastFromError } from '@/lib/toast'

interface SubscriptionPlan {
  id: number
  title: string
  subtitle?: string
  price_amount: number
  currency: string
  duration_unit: string
  duration_value: number
  custom_seconds?: number
  quota_reset_period: string
  quota_reset_custom_seconds?: number
  enabled: boolean
  sort_order: number
  allow_balance_pay?: boolean
  allow_wallet_overflow?: boolean
  max_purchase_per_user: number
  total_amount: number
  upgrade_group?: string
  downgrade_group?: string
  stripe_price_id?: string
  creem_product_id?: string
  waffo_pancake_product_id?: string
  created_at?: number
  updated_at?: number
}

interface UserSubscription {
  id: number
  user_id: number
  plan_id: number
  status: string
  source?: string
  start_time: number
  end_time: number
  amount_total: number
  amount_used: number
  next_reset_time?: number
}

const durationOptions = [
  { label: '年', value: 'year' },
  { label: '月', value: 'month' },
  { label: '日', value: 'day' },
  { label: '小时', value: 'hour' },
  { label: '自定义', value: 'custom' },
]

const resetOptions = [
  { label: '不重置', value: 'never' },
  { label: '每天', value: 'daily' },
  { label: '每周', value: 'weekly' },
  { label: '每月', value: 'monthly' },
  { label: '自定义', value: 'custom' },
]

const groupOptions = ref<{ label: string; value: string }[]>([])
const plans = ref<SubscriptionPlan[]>([])
const loading = ref(false)
const compliance = ref(false)

const columns: Column[] = [
  { key: 'title', label: '套餐', width: '200px' },
  { key: 'price_amount', label: '价格', align: 'right', width: '100px' },
  { key: 'duration', label: '有效期', width: '110px' },
  { key: 'quota', label: '总额度', align: 'right', width: '110px' },
  { key: 'reset', label: '额度重置', width: '110px', hideOnMobile: true },
  { key: 'group', label: '用户组', width: '120px', hideOnMobile: true },
  { key: 'sort_order', label: '排序', align: 'center', width: '70px', hideOnMobile: true },
  { key: 'enabled', label: '状态', align: 'center', width: '90px' },
  { key: 'actions', label: '操作', align: 'right', width: '180px', sticky: true },
]

const formOpen = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const emptyForm = () => ({
  title: '',
  subtitle: '',
  price_amount: '0',
  currency: 'USD',
  duration_unit: 'month',
  duration_value: '1',
  custom_seconds: '0',
  quota_reset_period: 'never',
  quota_reset_custom_seconds: '0',
  enabled: true,
  sort_order: '0',
  allow_balance_pay: true,
  allow_wallet_overflow: true,
  max_purchase_per_user: '0',
  total_amount: '0',
  upgrade_group: '',
  downgrade_group: '',
  stripe_price_id: '',
  creem_product_id: '',
  waffo_pancake_product_id: '',
})
const form = reactive(emptyForm())

function openCreate() {
  editingId.value = null
  Object.assign(form, emptyForm())
  formOpen.value = true
}

function openEdit(row: SubscriptionPlan) {
  editingId.value = row.id
  Object.assign(form, {
    title: row.title || '',
    subtitle: row.subtitle || '',
    price_amount: String(row.price_amount ?? 0),
    currency: row.currency || 'USD',
    duration_unit: row.duration_unit || 'month',
    duration_value: String(row.duration_value ?? 1),
    custom_seconds: String(row.custom_seconds ?? 0),
    quota_reset_period: row.quota_reset_period || 'never',
    quota_reset_custom_seconds: String(row.quota_reset_custom_seconds ?? 0),
    enabled: row.enabled !== false,
    sort_order: String(row.sort_order ?? 0),
    allow_balance_pay: row.allow_balance_pay !== false,
    allow_wallet_overflow: row.allow_wallet_overflow !== false,
    max_purchase_per_user: String(row.max_purchase_per_user ?? 0),
    total_amount: String(quotaUnitsToDisplay(Number(row.total_amount ?? 0))),
    upgrade_group: row.upgrade_group || '',
    downgrade_group: row.downgrade_group || '',
    stripe_price_id: row.stripe_price_id || '',
    creem_product_id: row.creem_product_id || '',
    waffo_pancake_product_id: row.waffo_pancake_product_id || '',
  })
  formOpen.value = true
}

function planPayload() {
  return {
    plan: {
      id: editingId.value ?? 0,
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      price_amount: Number(form.price_amount || 0),
      currency: 'USD',
      duration_unit: form.duration_unit,
      duration_value: Number(form.duration_value || 0),
      custom_seconds: Number(form.custom_seconds || 0),
      quota_reset_period: form.quota_reset_period,
      quota_reset_custom_seconds:
        form.quota_reset_period === 'custom' ? Number(form.quota_reset_custom_seconds || 0) : 0,
      enabled: form.enabled,
      sort_order: Number(form.sort_order || 0),
      allow_balance_pay: form.allow_balance_pay,
      allow_wallet_overflow: form.allow_wallet_overflow,
      max_purchase_per_user: Number(form.max_purchase_per_user || 0),
      total_amount: parseQuotaFromDisplay(Number(form.total_amount || 0)),
      upgrade_group: form.upgrade_group.trim(),
      downgrade_group: form.downgrade_group.trim(),
      stripe_price_id: form.stripe_price_id.trim(),
      creem_product_id: form.creem_product_id.trim(),
      waffo_pancake_product_id: form.waffo_pancake_product_id.trim(),
    },
  }
}

async function save() {
  if (!form.title.trim()) {
    toast.error('请填写套餐名称')
    return
  }
  saving.value = true
  try {
    const payload = planPayload()
    if (editingId.value) {
      await api.put(`/api/subscription/admin/plans/${editingId.value}`, payload)
      toast.success('套餐已更新')
    } else {
      await api.post('/api/subscription/admin/plans', payload)
      toast.success('套餐已创建')
    }
    formOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '保存失败')
  } finally {
    saving.value = false
  }
}

const toggleTarget = ref<{ row: SubscriptionPlan; enabled: boolean } | null>(null)
const toggling = ref(false)

function toggle(row: SubscriptionPlan, enabled: boolean) {
  toggleTarget.value = { row, enabled }
}

async function confirmToggle() {
  const target = toggleTarget.value
  if (!target) return
  toggling.value = true
  try {
    await api.patch(`/api/subscription/admin/plans/${target.row.id}`, { enabled: target.enabled })
    target.row.enabled = target.enabled
    toast.success(target.enabled ? '套餐已启用' : '套餐已停用')
    toggleTarget.value = null
  } catch (error) {
    toastFromError(error, '状态更新失败')
  } finally {
    toggling.value = false
  }
}

const resetOpen = ref(false)
const resetPlan = ref<SubscriptionPlan | null>(null)
const resetAdvance = ref(true)
const resetting = ref(false)
async function doReset() {
  if (!resetPlan.value) return
  resetting.value = true
  try {
    const res = await api.post<ApiResponse<{ reset_count?: number; user_count?: number }>>(
      `/api/subscription/admin/plans/${resetPlan.value.id}/subscriptions/reset`,
      { advance_reset_time: resetAdvance.value }
    )
    toast.success(`已重置 ${res.data?.reset_count ?? 0} 条订阅（${res.data?.user_count ?? 0} 位用户）`)
    resetOpen.value = false
  } catch (error) {
    toastFromError(error, '重置失败')
  } finally {
    resetting.value = false
  }
}

const subsOpen = ref(false)
const subsLoading = ref(false)
const subsUser = ref<{ id: number; username?: string } | null>(null)
const subsRows = ref<UserSubscription[]>([])
const bindPlanId = ref<number | ''>('')

const subsColumns: Column[] = [
  { key: 'id', label: 'ID', width: '70px' },
  { key: 'plan', label: '套餐', width: '150px' },
  { key: 'status', label: '状态', align: 'center', width: '90px' },
  { key: 'period', label: '有效期', width: '190px', hideOnMobile: true },
  { key: 'usage', label: '已用额度', align: 'right', width: '130px' },
  { key: 'source', label: '来源', width: '90px', hideOnMobile: true },
  { key: 'actions', label: '操作', align: 'right', width: '150px', sticky: true },
]

const planTitle = (id: number) => plans.value.find((item) => item.id === id)?.title ?? `#${id}`
const subStatus = (status: string) => {
  switch (status) {
    case 'active':
      return { text: '生效中', variant: 'success' as const }
    case 'expired':
      return { text: '已过期', variant: 'secondary' as const }
    case 'cancelled':
      return { text: '已取消', variant: 'danger' as const }
    default:
      return { text: status || '—', variant: 'outline' as const }
  }
}

async function openSubscriptions(userId: number, username?: string) {
  subsUser.value = { id: userId, username }
  subsRows.value = []
  subsOpen.value = true
  subsLoading.value = true
  try {
    const res = await api.get<ApiResponse<UserSubscription[]>>(
      `/api/subscription/admin/users/${userId}/subscriptions`
    )
    subsRows.value = res.data ?? []
  } catch (error) {
    toastFromError(error, '加载用户订阅失败')
  } finally {
    subsLoading.value = false
  }
}

async function bindSubscription() {
  if (!subsUser.value || !bindPlanId.value) {
    toast.error('请选择套餐')
    return
  }
  try {
    await api.post(`/api/subscription/admin/users/${subsUser.value.id}/subscriptions`, {
      plan_id: Number(bindPlanId.value),
    })
    toast.success('订阅已发放')
    await openSubscriptions(subsUser.value.id, subsUser.value.username)
  } catch (error) {
    toastFromError(error, '发放失败')
  }
}

async function invalidateSub(row: UserSubscription) {
  if (!subsUser.value) return
  if (!window.confirm('确认取消该订阅？用户组可能会相应回退。')) return
  try {
    await api.post(`/api/subscription/admin/user_subscriptions/${row.id}/invalidate`)
    toast.success('订阅已取消')
    await openSubscriptions(subsUser.value.id, subsUser.value.username)
  } catch (error) {
    toastFromError(error, '取消失败')
  }
}

async function deleteSub(row: UserSubscription) {
  if (!subsUser.value) return
  if (!window.confirm('确认删除该订阅记录？该操作不可恢复。')) return
  try {
    await api.delete(`/api/subscription/admin/user_subscriptions/${row.id}`)
    toast.success('订阅已删除')
    await openSubscriptions(subsUser.value.id, subsUser.value.username)
  } catch (error) {
    toastFromError(error, '删除失败')
  }
}

const lookupOpen = ref(false)
const lookupQuery = ref('')
const lookupLoading = ref(false)
interface UserOption { id: number; username: string; display_name?: string }
const lookupRows = ref<UserOption[]>([])
async function searchUsers() {
  lookupLoading.value = true
  try {
    const res = await api.get<ApiResponse<{ items?: UserOption[] } | UserOption[]>>('/api/user/', {
      p: 1,
      page_size: 30,
      keyword: lookupQuery.value || undefined,
    })
    const data = res.data
    lookupRows.value = Array.isArray(data) ? data : (data?.items ?? [])
  } catch (error) {
    toastFromError(error, '搜索用户失败')
  } finally {
    lookupLoading.value = false
  }
}

const durationLabel = (row: SubscriptionPlan) => {
  const unit = durationOptions.find((item) => item.value === row.duration_unit)?.label ?? row.duration_unit
  return row.duration_unit === 'custom' ? `自定义 ${row.custom_seconds ?? 0}s` : `${row.duration_value} ${unit}`
}
const resetLabel = (value: string) => resetOptions.find((item) => item.value === value)?.label ?? value ?? '—'

async function load() {
  loading.value = true
  try {
    const [plansRes, optionsRes, groupsRes] = await Promise.all([
      api.get<ApiResponse<SubscriptionPlan[] | { plan: SubscriptionPlan }[]>>('/api/subscription/admin/plans'),
      api.get<ApiResponse<{ key: string; value: string }[]>>('/api/option/'),
      api.get<ApiResponse<string[]>>('/api/group'),
    ])
    const raw = plansRes.data ?? []
    plans.value = raw.map((item) => ('plan' in item ? item.plan : (item as SubscriptionPlan)))
    const options = optionsRes.data ?? []
    compliance.value =
      options.find((item) => item.key === 'payment_setting.compliance_confirmed')?.value === 'true'
    groupOptions.value = (groupsRes.data ?? []).map((item) => ({ label: item, value: item }))
  } catch (error) {
    toastFromError(error, '加载订阅套餐失败')
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="订阅管理" description="管理订阅套餐、用户订阅与额度重置" :icon="CreditCard">
      <template #actions>
        <AppButton size="sm" variant="outline" @click="load">
          <RotateCcw class="size-3.5" /> 刷新
        </AppButton>
        <AppButton size="sm" :disabled="!compliance" @click="openCreate">
          <Plus class="size-3.5" /> 新建套餐
        </AppButton>
      </template>
    </PageHeader>

    <div
      v-if="!compliance"
      class="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      <Info class="mt-0.5 size-4 shrink-0" />
      <p>
        订阅套餐的新建与修改已锁定。请先在「系统设置 → 计费与支付 → 支付网关」中确认合规条款后再操作。
      </p>
    </div>

    <div class="card-surface p-0">
      <div class="flex items-center justify-between border-b border-border px-4 py-3">
        <p class="text-sm font-semibold">订阅套餐</p>
        <div class="flex items-center gap-2">
          <AppButton size="sm" variant="ghost" @click="lookupOpen = true">
            <Search class="size-3.5" /> 查询用户订阅
          </AppButton>
          <p class="text-xs text-muted-foreground">共 {{ plans.length }} 个套餐</p>
        </div>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="plans"
          :loading="loading"
          empty-title="还没有订阅套餐"
          empty-description="点击右上角「新建套餐」开始创建"
          min-width="1200px"
        >
          <template #cell-title="{ row }">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ row.title }}</p>
              <p v-if="row.subtitle" class="truncate text-[11px] text-muted-foreground">{{ row.subtitle }}</p>
            </div>
          </template>
          <template #cell-price_amount="{ row }">
            <span class="tabular-nums">${{ Number(row.price_amount || 0).toFixed(2) }}</span>
          </template>
          <template #cell-duration="{ row }">
            <span class="text-xs">{{ durationLabel(row as SubscriptionPlan) }}</span>
          </template>
          <template #cell-quota="{ row }">
            <span class="tabular-nums">{{ formatQuota(row.total_amount) }}</span>
          </template>
          <template #cell-reset="{ row }">
            <AppBadge variant="outline">{{ resetLabel(row.quota_reset_period) }}</AppBadge>
          </template>
          <template #cell-group="{ row }">
            <span class="text-xs text-muted-foreground">
              {{ [row.upgrade_group, row.downgrade_group].filter(Boolean).join(' → ') || '—' }}
            </span>
          </template>
          <template #cell-sort_order="{ row }">
            <span class="font-mono text-xs text-muted-foreground">{{ row.sort_order }}</span>
          </template>
          <template #cell-enabled="{ row }">
            <AppSwitch
              :model-value="row.enabled"
              :disabled="!compliance"
              @update:model-value="toggle(row as SubscriptionPlan, $event)"
            />
          </template>
          <template #cell-actions="{ row }">
            <div class="flex items-center justify-end gap-1">
              <AppButton variant="ghost" size="sm" :disabled="!compliance" @click="openEdit(row as SubscriptionPlan)">
                <Pencil class="size-3.5" /> 编辑
              </AppButton>
              <AppButton variant="ghost" size="sm" @click="() => { resetPlan = row as SubscriptionPlan; resetAdvance = true; resetOpen = true }">
                <RotateCcw class="size-3.5" /> 重置
              </AppButton>
            </div>
          </template>
        </DataTable>
      </div>
    </div>

    <AppDialog
      v-model="formOpen"
      :title="editingId ? '编辑订阅套餐' : '新建订阅套餐'"
      description="配置套餐价格、有效期、额度与用户组规则"
      size="lg"
    >
      <div class="space-y-4">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">套餐名称</label>
            <AppInput v-model="form.title" placeholder="例如：月度会员" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">副标题</label>
            <AppInput v-model="form.subtitle" placeholder="可选" />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">价格（USD）</label>
            <AppInput v-model="form.price_amount" placeholder="0" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">排序</label>
            <AppInput v-model="form.sort_order" placeholder="0" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">有效期单位</label>
            <AppSelect v-model="form.duration_unit" :options="durationOptions" size="sm" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">有效期数值</label>
            <AppInput v-model="form.duration_value" placeholder="1" />
          </div>
        </div>

        <div v-if="form.duration_unit === 'custom'" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">自定义秒数</label>
            <AppInput v-model="form.custom_seconds" placeholder="0" />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">总额度（美元）</label>
            <AppInput v-model="form.total_amount" placeholder="0 表示不限" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">额度重置</label>
            <AppSelect v-model="form.quota_reset_period" :options="resetOptions" size="sm" />
          </div>
          <div v-if="form.quota_reset_period === 'custom'" class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">重置周期（秒）</label>
            <AppInput v-model="form.quota_reset_custom_seconds" placeholder="0" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">每人限购（0 不限）</label>
            <AppInput v-model="form.max_purchase_per_user" placeholder="0" />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">购买后升级到用户组</label>
            <AppSelect
              v-model="form.upgrade_group"
              :options="[{ label: '不改变', value: '' }, ...groupOptions]"
              size="sm"
            />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground">到期后降级到用户组</label>
            <AppSelect
              v-model="form.downgrade_group"
              :options="[{ label: '恢复原组', value: '' }, ...groupOptions]"
              size="sm"
            />
          </div>
        </div>

        <div class="space-y-3 rounded-lg border border-border p-3">
          <p class="text-xs font-medium text-muted-foreground">支付渠道商品 ID（可选）</p>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <AppInput v-model="form.stripe_price_id" placeholder="Stripe Price ID" />
            <AppInput v-model="form.creem_product_id" placeholder="Creem Product ID" />
            <AppInput v-model="form.waffo_pancake_product_id" placeholder="Pancake Product ID" />
          </div>
        </div>

        <div class="flex flex-wrap gap-6 rounded-lg border border-border p-3">
          <label class="flex items-center gap-2 text-sm">
            <AppSwitch v-model="form.enabled" /> 启用套餐
          </label>
          <label class="flex items-center gap-2 text-sm">
            <AppSwitch v-model="form.allow_balance_pay" /> 允许余额购买
          </label>
          <label class="flex items-center gap-2 text-sm">
            <AppSwitch v-model="form.allow_wallet_overflow" /> 允许额度用尽后走钱包
          </label>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="formOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="save">保存</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="resetOpen" title="重置订阅额度" description="重置该套餐下所有生效订阅的已用额度">
      <p class="text-sm">
        确认重置套餐 <span class="font-medium">{{ resetPlan?.title }}</span> 下所有用户的订阅额度？
      </p>
      <label class="mt-4 flex items-center gap-2 text-sm">
        <AppSwitch v-model="resetAdvance" /> 同时推进下次重置时间
      </label>
      <template #footer>
        <AppButton variant="outline" @click="resetOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="resetting" @click="doReset">确认重置</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      :model-value="toggleTarget !== null"
      :title="toggleTarget?.enabled ? '确认启用套餐' : '确认停用套餐'"
      size="sm"
      @update:model-value="toggleTarget = null"
    >
      <p class="text-sm text-muted-foreground">
        <template v-if="toggleTarget?.enabled">
          启用后，套餐 <span class="font-medium">{{ toggleTarget.row.title }}</span> 将展示给用户。确认继续？
        </template>
        <template v-else>
          停用后，套餐 <span class="font-medium">{{ toggleTarget?.row.title }}</span> 将不再展示给用户，历史订单不受影响。确认继续？
        </template>
      </p>
      <template #footer>
        <AppButton variant="outline" @click="toggleTarget = null">取消</AppButton>
        <AppButton
          :variant="toggleTarget?.enabled ? 'primary' : 'destructive'"
          :loading="toggling"
          @click="confirmToggle"
        >
          {{ toggleTarget?.enabled ? '启用' : '停用' }}
        </AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="lookupOpen" title="查询用户订阅" description="按用户名查找用户并管理其订阅" size="lg">
      <div class="flex gap-2">
        <AppInput v-model="lookupQuery" placeholder="输入用户名关键字" class="flex-1" @keyup.enter="searchUsers" />
        <AppButton size="sm" :loading="lookupLoading" @click="searchUsers">
          <Search class="size-3.5" /> 搜索
        </AppButton>
      </div>
      <div class="mt-3 space-y-1">
        <button
          v-for="user in lookupRows"
          :key="user.id"
          class="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
          @click="() => { lookupOpen = false; openSubscriptions(user.id, user.username) }"
        >
          <span class="font-medium">{{ user.username }}</span>
          <span class="text-xs text-muted-foreground">#{{ user.id }} · {{ user.display_name || '' }}</span>
        </button>
        <p v-if="!lookupRows.length && !lookupLoading" class="py-6 text-center text-xs text-muted-foreground">
          输入关键字并搜索用户
        </p>
      </div>
    </AppDialog>

    <AppDialog
      v-model="subsOpen"
      :title="`用户订阅 · ${subsUser?.username || ''}`"
      :description="`用户 ID #${subsUser?.id || ''} 的订阅记录`"
      size="lg"
    >
      <div class="mb-3 flex items-end gap-2">
        <div class="min-w-0 flex-1 space-y-1">
          <label class="text-xs font-medium text-muted-foreground">从套餐发放订阅</label>
          <AppSelect
            v-model="bindPlanId"
            :options="plans.map((p) => ({ label: p.title, value: p.id }))"
            placeholder="选择套餐"
          />
        </div>
        <AppButton size="sm" @click="bindSubscription">发放</AppButton>
      </div>

      <DataTable
        :columns="subsColumns"
        :rows="subsRows"
        :loading="subsLoading"
        empty-title="该用户暂无订阅"
        min-width="800px"
      >
        <template #cell-plan="{ row }">
          <span class="text-sm">{{ planTitle(row.plan_id) }}</span>
        </template>
        <template #cell-status="{ row }">
          <AppBadge :variant="subStatus(row.status).variant">{{ subStatus(row.status).text }}</AppBadge>
        </template>
        <template #cell-period="{ row }">
          <span class="text-xs text-muted-foreground">
            {{ formatDate(row.start_time) }} ~ {{ formatDate(row.end_time) }}
            <span v-if="row.next_reset_time"> · 重置 {{ formatDateTime(row.next_reset_time) }}</span>
          </span>
        </template>
        <template #cell-usage="{ row }">
          <span class="font-mono text-xs tabular-nums">
            {{ formatQuota(row.amount_used) }} / {{ formatQuota(row.amount_total) }}
          </span>
        </template>
        <template #cell-source="{ row }">
          <AppBadge variant="outline">{{ row.source || 'order' }}</AppBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex items-center justify-end gap-1">
            <AppButton
              v-if="row.status === 'active'"
              variant="ghost"
              size="sm"
              @click="invalidateSub(row as UserSubscription)"
            >
              取消
            </AppButton>
            <AppButton variant="ghost" size="icon" title="删除" @click="deleteSub(row as UserSubscription)">
              <Trash2 class="size-3.5 text-destructive" />
            </AppButton>
          </div>
        </template>
      </DataTable>
    </AppDialog>
  </div>
</template>
