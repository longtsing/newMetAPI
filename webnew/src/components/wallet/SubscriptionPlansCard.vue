<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, Crown, RefreshCw, Sparkles } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatDateTime, formatQuota } from '@/lib/format'
import type { TopupInfo } from '@/lib/payment'
import { toast, toastFromError } from '@/lib/toast'
import SubscriptionPurchaseDialog from './SubscriptionPurchaseDialog.vue'
import {
  formatPlanDuration,
  formatResetPeriod,
  getPublicPlans,
  getSelfSubscriptionFull,
  updateBillingPreference,
  type PlanRecord,
  type UserSubscriptionRecord,
} from './subscription-api'

const props = defineProps<{
  topupInfo: TopupInfo | null
  userQuota?: number
}>()

const emit = defineEmits<{ (event: 'purchased'): void }>()

const plans = ref<PlanRecord[]>([])
const activeSubscriptions = ref<UserSubscriptionRecord[]>([])
const allSubscriptions = ref<UserSubscriptionRecord[]>([])
const billingPreference = ref('subscription_first')
const loading = ref(true)
const refreshing = ref(false)
const purchaseOpen = ref(false)
const selectedPlan = ref<PlanRecord | null>(null)

const preferenceOptions = [
  { value: 'subscription_first', label: '订阅优先' },
  { value: 'wallet_first', label: '钱包优先' },
  { value: 'subscription_only', label: '仅使用订阅' },
  { value: 'wallet_only', label: '仅使用钱包' },
]

const hasActive = computed(() => activeSubscriptions.value.length > 0)
const hasAny = computed(() => allSubscriptions.value.length > 0)
const disablePref = computed(() => !hasActive.value)
const isSubPref = computed(() =>
  ['subscription_first', 'subscription_only'].includes(billingPreference.value)
)

const planTitleMap = computed(() => {
  const map = new Map<number, string>()
  for (const record of plans.value) {
    if (record.plan?.id) map.set(record.plan.id, record.plan.title || '')
  }
  return map
})

const planPurchaseCountMap = computed(() => {
  const map = new Map<number, number>()
  for (const record of allSubscriptions.value) {
    const planId = record.subscription?.plan_id
    if (!planId) continue
    map.set(planId, (map.get(planId) || 0) + 1)
  }
  return map
})

function planTitle(id: number): string {
  return planTitleMap.value.get(id) || `套餐 #${id}`
}

function remainingDays(record: UserSubscriptionRecord): number {
  const endTime = Number(record.subscription?.end_time || 0)
  if (!endTime) return 0
  return Math.max(0, Math.ceil((endTime - Date.now() / 1000) / 86_400))
}

function usagePercent(record: UserSubscriptionRecord): number {
  const total = Number(record.subscription?.amount_total || 0)
  const used = Number(record.subscription?.amount_used || 0)
  if (total <= 0) return 0
  return Math.round((used / total) * 100)
}

function statusOf(record: UserSubscriptionRecord): {
  label: string
  variant: 'success' | 'warning' | 'secondary'
} {
  const sub = record.subscription
  const expired = (Number(sub?.end_time || 0)) < Date.now() / 1000
  if (expired) return { label: '已过期', variant: 'secondary' }
  if (sub?.status === 'cancelled') return { label: '已取消', variant: 'warning' }
  if (sub?.status === 'active') return { label: '生效中', variant: 'success' }
  return { label: sub?.status || '未知', variant: 'secondary' }
}

async function fetchPlans() {
  try {
    const res = await getPublicPlans()
    plans.value = res.data ?? []
  } catch {
    plans.value = []
  }
}

async function fetchSelfSubscription() {
  try {
    const res = await getSelfSubscriptionFull()
    const data = res.data
    if (data) {
      billingPreference.value = data.billing_preference || 'subscription_first'
      activeSubscriptions.value = data.subscriptions ?? []
      allSubscriptions.value = data.all_subscriptions ?? []
    }
  } catch {
    // 订阅接口不可用时保留空列表
  }
}

async function refresh() {
  refreshing.value = true
  try {
    await fetchSelfSubscription()
  } finally {
    refreshing.value = false
  }
}

async function changePreference(value: string) {
  const previous = billingPreference.value
  if (value === previous) return
  billingPreference.value = value
  try {
    await updateBillingPreference(value)
    toast.success('计费偏好已更新')
  } catch (error) {
    billingPreference.value = previous
    toastFromError(error, '更新计费偏好失败')
  }
}

function openPurchase(record: PlanRecord) {
  selectedPlan.value = record
  purchaseOpen.value = true
}

function onDialogUpdate(open: boolean) {
  purchaseOpen.value = open
  if (!open) void fetchSelfSubscription()
}

function onPurchased() {
  emit('purchased')
}

onMounted(async () => {
  loading.value = true
  await Promise.all([fetchPlans(), fetchSelfSubscription()])
  loading.value = false
})
</script>

<template>
  <AppCard v-if="loading || plans.length || hasAny">
    <div class="flex items-center gap-2">
      <Crown class="size-4 text-warning" />
      <p class="text-sm font-semibold">订阅套餐</p>
      <span class="text-xs text-muted-foreground">订阅套餐可用于访问模型</span>
    </div>

    <!-- 我的订阅与计费偏好 -->
    <div class="mt-4 rounded-xl border border-border p-3 sm:p-4">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-medium">我的订阅</span>
          <span class="flex items-center gap-1.5 text-xs">
            <span
              class="size-1.5 rounded-full"
              :class="hasActive ? 'bg-success' : 'bg-muted-foreground'"
            />
            <span v-if="hasActive" class="text-success">{{ activeSubscriptions.length }} 个生效中</span>
            <span v-else class="text-muted-foreground">无有效订阅</span>
            <template v-if="allSubscriptions.length > activeSubscriptions.length">
              <span class="text-muted-foreground/40">·</span>
              <span class="text-muted-foreground">
                {{ allSubscriptions.length - activeSubscriptions.length }} 个已过期
              </span>
            </template>
          </span>
        </div>
        <div class="flex w-full items-center gap-2 sm:w-auto">
          <select
            :value="billingPreference"
            class="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs outline-none sm:w-[150px] sm:flex-none"
            @change="changePreference(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="option in preferenceOptions"
              :key="option.value"
              :value="option.value"
              :disabled="disablePref && ['subscription_first', 'subscription_only'].includes(option.value)"
            >
              {{ option.label }}{{ disablePref && ['subscription_first', 'subscription_only'].includes(option.value) ? '（无有效订阅）' : '' }}
            </option>
          </select>
          <AppButton variant="ghost" size="icon" :loading="refreshing" title="刷新订阅状态" @click="refresh">
            <RefreshCw class="size-3.5" :class="refreshing ? 'animate-spin' : ''" />
          </AppButton>
        </div>
      </div>

      <p v-if="disablePref && isSubPref" class="mt-2 text-xs text-muted-foreground">
        {{ billingPreference === 'subscription_only'
          ? '当前偏好为「仅使用订阅」，但没有生效中的订阅，请求将被拒绝。'
          : '当前偏好为「订阅优先」，但没有生效中的订阅，将自动使用钱包余额。' }}
      </p>

      <template v-if="hasAny">
        <div class="my-3 border-t border-border" />
        <div class="max-h-64 space-y-2 overflow-y-auto pr-1">
          <div
            v-for="record in allSubscriptions"
            :key="record.subscription?.id"
            class="rounded-lg border border-border bg-background p-3 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <span class="truncate font-medium">
                  {{ planTitle(record.subscription?.plan_id ?? 0) }} · 订阅 #{{ record.subscription?.id }}
                </span>
                <AppBadge :variant="statusOf(record).variant">{{ statusOf(record).label }}</AppBadge>
              </div>
              <span v-if="statusOf(record).variant === 'success'" class="shrink-0 text-muted-foreground">
                剩余 {{ remainingDays(record) }} 天
              </span>
            </div>
            <p class="mt-1.5 text-muted-foreground">
              {{ statusOf(record).variant === 'success' ? '有效期至' : '结束于' }}
              {{ formatDateTime(record.subscription?.end_time) }}
            </p>
            <p v-if="statusOf(record).variant === 'success' && record.subscription?.next_reset_time" class="mt-1 text-muted-foreground">
              下次重置：{{ formatDateTime(record.subscription.next_reset_time) }}
            </p>
            <p class="mt-1 text-muted-foreground">
              总额度：{{ Number(record.subscription?.amount_total || 0) > 0
                ? `${formatQuota(record.subscription?.amount_used ?? 0)} / ${formatQuota(record.subscription?.amount_total ?? 0)} · 剩余 ${formatQuota(Math.max(0, Number(record.subscription?.amount_total ?? 0) - Number(record.subscription?.amount_used ?? 0)))}`
                : '无限制' }}
              <span v-if="Number(record.subscription?.amount_total || 0) > 0" class="ml-2">
                已用 {{ usagePercent(record) }}%
              </span>
            </p>
            <div
              v-if="Number(record.subscription?.amount_total || 0) > 0 && statusOf(record).variant === 'success'"
              class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div class="h-full rounded-full bg-primary" :style="{ width: `${usagePercent(record)}%` }" />
            </div>
          </div>
        </div>
      </template>
      <p v-else class="mt-2 text-xs text-muted-foreground">订阅套餐可用于访问模型。</p>
    </div>

    <!-- 可售套餐 -->
    <div v-if="plans.length" class="mt-4 grid gap-3 xl:grid-cols-2">
      <div
        v-for="(record, index) in plans"
        :key="record.plan?.id"
        class="flex h-full flex-col rounded-xl border border-border p-4"
        :class="index === 0 && plans.length > 1 ? 'border-primary/70 shadow-sm' : ''"
      >
        <div class="mb-2 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h4 class="truncate font-semibold">{{ record.plan?.title || '订阅套餐' }}</h4>
            <p v-if="record.plan?.subtitle" class="truncate text-xs text-muted-foreground">
              {{ record.plan.subtitle }}
            </p>
          </div>
          <AppBadge v-if="index === 0 && plans.length > 1" variant="info">
            <Sparkles class="size-3" /> 推荐
          </AppBadge>
        </div>

        <div class="py-2">
          <span class="text-2xl font-bold text-primary">{{ formatBillingCurrencyFromUSD(record.plan?.price_amount ?? 0, { digitsLarge: 2, digitsSmall: 2, abbreviate: false }) }}</span>
        </div>

        <div class="flex-1 space-y-1.5 pb-3 text-xs text-muted-foreground">
          <p class="flex items-center gap-2">
            <Check class="size-3 shrink-0 text-primary" /> 有效期：{{ formatPlanDuration(record.plan ?? {}) }}
          </p>
          <p v-if="formatResetPeriod(record.plan ?? {}) !== '不重置'" class="flex items-center gap-2">
            <Check class="size-3 shrink-0 text-primary" /> 额度重置：{{ formatResetPeriod(record.plan ?? {}) }}
          </p>
          <p class="flex items-center gap-2">
            <Check class="size-3 shrink-0 text-primary" />
            总额度：{{ Number(record.plan?.total_amount ?? 0) > 0 ? formatQuota(record.plan?.total_amount) : '无限制' }}
          </p>
          <p v-if="Number(record.plan?.max_purchase_per_user ?? 0) > 0" class="flex items-center gap-2">
            <Check class="size-3 shrink-0 text-primary" /> 购买限制：{{ record.plan?.max_purchase_per_user }} 次
          </p>
          <p v-if="record.plan?.upgrade_group" class="flex items-center gap-2">
            <Check class="size-3 shrink-0 text-primary" /> 升级用户组：{{ record.plan.upgrade_group }}
          </p>
        </div>

        <div class="mb-3 border-t border-border" />
        <AppButton
          v-if="Number(record.plan?.max_purchase_per_user ?? 0) > 0 &&
            (planPurchaseCountMap.get(record.plan?.id ?? 0) ?? 0) >= Number(record.plan?.max_purchase_per_user ?? 0)"
          variant="outline"
          block
          disabled
          title="已达到该套餐的购买上限"
        >
          已达上限
        </AppButton>
        <AppButton v-else variant="outline" block @click="openPurchase(record)">立即订阅</AppButton>
      </div>
    </div>
    <p v-else class="py-4 text-center text-sm text-muted-foreground">暂无可售套餐</p>

    <SubscriptionPurchaseDialog
      :model-value="purchaseOpen"
      :plan="selectedPlan"
      :topup-info="props.topupInfo"
      :user-quota="props.userQuota"
      :purchase-limit="Number(selectedPlan?.plan?.max_purchase_per_user ?? 0) || undefined"
      :purchase-count="selectedPlan?.plan?.id ? planPurchaseCountMap.get(selectedPlan.plan.id) : undefined"
      @update:model-value="onDialogUpdate"
      @purchased="onPurchased"
    />
  </AppCard>
</template>
