<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Ban, Plus, RotateCcw, Trash2 } from 'lucide-vue-next'

import type { UserDetail } from '@/types/user'
import type { ApiResponse } from '@/lib/api'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'

interface Plan {
  id: number
  title: string
  price_amount?: number
  enabled?: boolean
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

const props = defineProps<{
  modelValue: boolean
  user: UserDetail
}>()

const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const plans = ref<Plan[]>([])
const subscriptions = ref<UserSubscription[]>([])
const selectedPlan = ref<string | number>('')
const busy = ref(false)

const resetTarget = ref<UserSubscription | null>(null)
const resetOpen = ref(false)
const advanceResetTime = ref(true)
const resetting = ref(false)

const confirmAction = ref<{ type: 'invalidate' | 'delete'; row: UserSubscription } | null>(null)
const confirmOpen = ref(false)
const acting = ref(false)

const planTitle = (id: number) => plans.value.find((item) => item.id === id)?.title ?? `#${id}`

const planOptions = computed(() =>
  plans.value.map((plan) => ({
    label: `${plan.title} ($${Number(plan.price_amount || 0).toFixed(2)})`,
    value: plan.id,
  }))
)

function isActive(row: UserSubscription): boolean {
  const now = Math.floor(Date.now() / 1000)
  const expired = (row.end_time || 0) > 0 && row.end_time < now
  return row.status === 'active' && !expired
}

const statusLabel = (row: UserSubscription) => {
  if (isActive(row)) return '生效中'
  if (row.status === 'cancelled') return '已失效'
  return '已过期'
}

const statusVariant = (row: UserSubscription) => {
  if (isActive(row)) return 'success' as const
  return 'secondary' as const
}

async function load() {
  loading.value = true
  try {
    const [plansRes, subsRes] = await Promise.all([
      api.get<{ success: boolean; data?: Plan[] | { plan: Plan }[] }>('/api/subscription/admin/plans'),
      api.get<{ success: boolean; data?: UserSubscription[] }>(
        `/api/subscription/admin/users/${props.user.id}/subscriptions`
      ),
    ])
    const rawPlans = plansRes.data ?? []
    plans.value = Array.isArray(rawPlans)
      ? (rawPlans as Plan[])
      : (rawPlans as { plan: Plan }[]).map((item) => item.plan)
    subscriptions.value = subsRes.data ?? []
  } catch (error) {
    toastFromError(error, '加载订阅失败')
  } finally {
    loading.value = false
  }
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      selectedPlan.value = ''
      void load()
    }
  },
  { immediate: true }
)

async function grant() {
  if (!selectedPlan.value) {
    toast.error('请选择套餐')
    return
  }
  busy.value = true
  try {
    await api.post(`/api/subscription/admin/users/${props.user.id}/subscriptions`, {
      plan_id: Number(selectedPlan.value),
    })
    toast.success('订阅已发放')
    selectedPlan.value = ''
    await load()
  } catch (error) {
    toastFromError(error, '发放失败')
  } finally {
    busy.value = false
  }
}

function requestReset(row: UserSubscription) {
  if (!isActive(row)) return
  resetTarget.value = row
  advanceResetTime.value = true
  resetOpen.value = true
}

async function doReset() {
  const target = resetTarget.value
  if (!target) return
  resetOpen.value = false
  resetting.value = true
  try {
    const res = await api.post<ApiResponse<{ reset_count?: number }>>(
      `/api/subscription/admin/users/${props.user.id}/subscriptions/reset`,
      { plan_id: target.plan_id, advance_reset_time: advanceResetTime.value }
    )
    toast.success(`已重置 ${res.data?.reset_count ?? 0} 条订阅`)
    await load()
  } catch (error) {
    toastFromError(error, '重置失败')
  } finally {
    resetting.value = false
    resetTarget.value = null
  }
}

function requestAction(type: 'invalidate' | 'delete', row: UserSubscription) {
  if (type === 'invalidate' && !isActive(row)) return
  confirmAction.value = { type, row }
  confirmOpen.value = true
}

async function doConfirmAction() {
  const action = confirmAction.value
  if (!action) return
  confirmOpen.value = false
  acting.value = true
  try {
    if (action.type === 'invalidate') {
      await api.post(`/api/subscription/admin/user_subscriptions/${action.row.id}/invalidate`)
      toast.success('订阅已取消')
    } else {
      await api.delete(`/api/subscription/admin/user_subscriptions/${action.row.id}`)
      toast.success('订阅已删除')
    }
    await load()
  } catch (error) {
    toastFromError(error, action.type === 'invalidate' ? '取消失败' : '删除失败')
  } finally {
    acting.value = false
    confirmAction.value = null
  }
}
</script>

<template>
  <AppDialog
    v-model="open"
    title="管理用户订阅"
    :description="`为 ${props.user.username} 发放与管理订阅套餐`"
    size="lg"
  >
    <div class="space-y-4">
      <div class="flex items-center gap-2">
        <div class="min-w-0 flex-1">
          <AppSelect v-model="selectedPlan" :options="planOptions" placeholder="选择套餐" />
        </div>
        <AppButton :loading="busy" @click="grant">
          <Plus class="size-3.5" /> 发放
        </AppButton>
      </div>

      <div v-if="loading" class="py-8 text-center text-sm text-muted-foreground">加载中…</div>
      <div
        v-else-if="!subscriptions.length"
        class="rounded-lg border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground"
      >
        该用户暂无订阅
      </div>
      <div v-else class="divide-y divide-border rounded-lg border border-border">
        <div v-for="row in subscriptions" :key="row.id" class="space-y-2 px-3 py-3">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-xs font-medium">{{ planTitle(row.plan_id) }}</p>
              <p class="text-[11px] text-muted-foreground">
                {{ formatDateTime(row.start_time) }} → {{ formatDateTime(row.end_time) }}
              </p>
            </div>
            <AppBadge :variant="statusVariant(row)">{{ statusLabel(row) }}</AppBadge>
          </div>
          <div class="flex items-center justify-between gap-3">
            <p class="text-[11px] text-muted-foreground">
              已用 {{ row.amount_used }} / {{ row.amount_total }} · 来源 {{ row.source || '—' }}
            </p>
            <div class="flex shrink-0 items-center gap-1">
              <AppButton
                variant="ghost"
                size="icon"
                title="按套餐重置额度"
                :disabled="!isActive(row)"
                @click="requestReset(row)"
              >
                <RotateCcw class="size-3.5" />
              </AppButton>
              <AppButton
                variant="ghost"
                size="icon"
                title="取消订阅"
                :disabled="!isActive(row)"
                @click="requestAction('invalidate', row)"
              >
                <Ban class="size-3.5 text-warning" />
              </AppButton>
              <AppButton variant="ghost" size="icon" title="删除记录" @click="requestAction('delete', row)">
                <Trash2 class="size-3.5 text-destructive" />
              </AppButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  </AppDialog>

  <AppDialog
    v-model="confirmOpen"
    :title="confirmAction?.type === 'invalidate' ? '确认取消订阅' : '确认删除订阅'"
    :description="
      confirmAction?.type === 'invalidate'
        ? '取消后该订阅立即失效，历史记录不受影响。'
        : '删除将永久移除该订阅记录，包括权益明细。'
    "
    size="sm"
  >
    <p class="text-sm">
      {{ confirmAction?.type === 'invalidate' ? '确认取消该订阅？' : '确认删除该订阅记录？该操作不可恢复。' }}
    </p>
    <template #footer>
      <AppButton variant="outline" @click="confirmOpen = false">取消</AppButton>
      <AppButton
        :variant="confirmAction?.type === 'delete' ? 'destructive' : 'primary'"
        :loading="acting"
        @click="doConfirmAction"
      >
        确认
      </AppButton>
    </template>
  </AppDialog>

  <AppDialog
    v-model="resetOpen"
    title="重置订阅额度"
    :description="`按套餐「${planTitle(resetTarget?.plan_id ?? 0)}」重置该用户的生效订阅额度`"
    size="sm"
  >
    <label class="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
      <span>推进下次重置时间</span>
      <AppSwitch v-model="advanceResetTime" />
    </label>
    <template #footer>
      <AppButton variant="outline" @click="resetOpen = false">取消</AppButton>
      <AppButton :loading="resetting" @click="doReset">重置额度</AppButton>
    </template>
  </AppDialog>
</template>
