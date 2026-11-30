<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CalendarClock, Crown, Package, Wallet } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatQuota } from '@/lib/format'
import { submitPaymentForm, type TopupInfo } from '@/lib/payment'
import { toast, toastFromError } from '@/lib/toast'
import {
  balanceCostForPlan,
  formatPlanDuration,
  formatResetPeriod,
  paySubscriptionBalance,
  paySubscriptionCreem,
  paySubscriptionEpay,
  paySubscriptionStripe,
  paySubscriptionWaffoPancake,
  type PlanRecord,
} from './subscription-api'

const props = defineProps<{
  modelValue: boolean
  plan: PlanRecord | null
  topupInfo: TopupInfo | null
  userQuota?: number
  purchaseLimit?: number
  purchaseCount?: number
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'purchased'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const paying = ref(false)
const selectedEpayMethod = ref('')
const plan = computed(() => props.plan?.plan ?? null)

const epayMethods = computed(() =>
  (props.topupInfo?.pay_methods ?? []).filter(
    (method) => method.type && method.type !== 'stripe' && method.type !== 'creem'
  )
)
const hasStripe = computed(
  () => !!props.topupInfo?.enable_stripe_topup && !!plan.value?.stripe_price_id
)
const hasCreem = computed(
  () => !!props.topupInfo?.enable_creem_topup && !!plan.value?.creem_product_id
)
const hasWaffoPancake = computed(
  () => !!props.topupInfo?.enable_waffo_pancake_topup && !!plan.value?.waffo_pancake_product_id
)
const hasEpay = computed(
  () => !!props.topupInfo?.enable_online_topup && epayMethods.value.length > 0
)
const epayOptions = computed(() =>
  epayMethods.value.map((method) => ({ label: method.name || method.type, value: method.type }))
)

const price = computed(() =>
  formatBillingCurrencyFromUSD(plan.value?.price_amount ?? 0, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })
)
const totalAmount = computed(() => Number(plan.value?.total_amount ?? 0))
const balanceCost = computed(() =>
  plan.value ? balanceCostForPlan(plan.value) : 0
)
const userQuota = computed(() => Math.max(0, Number(props.userQuota ?? 0)))
const allowBalancePay = computed(() => plan.value?.allow_balance_pay !== false)
const insufficientBalance = computed(() => userQuota.value < balanceCost.value)
const limitReached = computed(
  () =>
    (props.purchaseLimit ?? 0) > 0 && (props.purchaseCount ?? 0) >= (props.purchaseLimit ?? 0)
)
const resetPeriod = computed(() =>
  plan.value ? formatResetPeriod(plan.value) : '不重置'
)

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen && epayMethods.value.length) selectedEpayMethod.value = epayMethods.value[0].type
    else if (!isOpen) selectedEpayMethod.value = ''
  }
)

function finish(message: string) {
  toast.success(message)
  open.value = false
  emit('purchased')
}

async function payStripe() {
  if (!plan.value) return
  paying.value = true
  try {
    const res = await paySubscriptionStripe(plan.value.id)
    const url = res.data?.pay_link || res.data?.checkout_url || (res as { url?: string }).url
    if (!url) throw new Error(res.message || '未返回支付链接')
    window.open(url, '_blank', 'noopener')
    finish('支付页面已打开')
  } catch (error) {
    toastFromError(error, '支付请求失败')
  } finally {
    paying.value = false
  }
}

async function payCreem() {
  if (!plan.value) return
  paying.value = true
  try {
    const res = await paySubscriptionCreem(plan.value.id)
    const url = res.data?.checkout_url || (res as { url?: string }).url
    if (!url) throw new Error(res.message || '未返回支付链接')
    window.open(url, '_blank', 'noopener')
    finish('支付页面已打开')
  } catch (error) {
    toastFromError(error, '支付请求失败')
  } finally {
    paying.value = false
  }
}

async function payWaffoPancake() {
  if (!plan.value) return
  paying.value = true
  try {
    const res = await paySubscriptionWaffoPancake(plan.value.id)
    const url = res.data?.checkout_url || (res as { url?: string }).url
    if (!url) throw new Error(res.message || '未返回支付链接')
    window.location.href = url
  } catch (error) {
    toastFromError(error, '支付请求失败')
  } finally {
    paying.value = false
  }
}

async function payEpay() {
  if (!plan.value) return
  if (!selectedEpayMethod.value) {
    toast.error('请选择支付方式')
    return
  }
  paying.value = true
  try {
    const res = await paySubscriptionEpay(plan.value.id, selectedEpayMethod.value)
    if (!res.url) throw new Error(res.message || '未返回支付地址')
    submitPaymentForm(res.url, res.form as Record<string, unknown>)
    finish('支付已发起')
  } catch (error) {
    toastFromError(error, '支付请求失败')
  } finally {
    paying.value = false
  }
}

async function payBalance() {
  if (!plan.value) return
  if (!allowBalancePay.value) {
    toast.error('该套餐不支持余额购买')
    return
  }
  paying.value = true
  try {
    await paySubscriptionBalance(plan.value.id)
    finish('订阅购买成功')
  } catch (error) {
    toastFromError(error, '支付请求失败')
  } finally {
    paying.value = false
  }
}
</script>

<template>
  <AppDialog v-model="open" title="购买订阅" description="确认套餐信息并选择支付方式" size="sm">
    <div v-if="plan" class="space-y-4">
      <div class="space-y-2.5 rounded-lg border border-border bg-muted/30 p-4 text-sm">
        <div class="flex justify-between gap-3">
          <span class="text-muted-foreground">套餐名称</span>
          <span class="max-w-[200px] truncate font-medium">{{ plan.title }}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-muted-foreground">有效期</span>
          <span class="flex items-center gap-1">
            <CalendarClock class="size-3.5" /> {{ formatPlanDuration(plan) }}
          </span>
        </div>
        <div v-if="resetPeriod !== '不重置'" class="flex justify-between gap-3">
          <span class="text-muted-foreground">重置周期</span>
          <span>{{ resetPeriod }}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-muted-foreground">套餐额度</span>
          <span class="flex items-center gap-1">
            <Package class="size-3.5" />
            {{ totalAmount > 0 ? formatQuota(totalAmount) : '无限制' }}
          </span>
        </div>
        <div v-if="plan.upgrade_group" class="flex justify-between gap-3">
          <span class="text-muted-foreground">升级用户组</span>
          <span>{{ plan.upgrade_group }}</span>
        </div>
        <div class="flex items-center justify-between border-t border-border pt-2.5">
          <span class="font-medium">应付金额</span>
          <span class="text-lg font-bold text-primary">{{ price }}</span>
        </div>
      </div>

      <div v-if="limitReached" class="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
        已购买 {{ purchaseCount ?? 0 }} 次，达到该套餐的购买上限（{{ purchaseLimit }}）。
      </div>

      <div class="space-y-2 rounded-lg border border-border p-3 text-xs">
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground">余额购买所需</span>
          <span>{{ formatQuota(balanceCost) }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground">当前可用余额</span>
          <span>{{ formatQuota(userQuota) }}</span>
        </div>
        <p v-if="!allowBalancePay" class="text-warning">该套餐不支持余额购买。</p>
        <p v-else-if="insufficientBalance" class="text-destructive">余额不足，无法使用余额购买。</p>
        <AppButton
          block
          variant="outline"
          :loading="paying"
          :disabled="limitReached || !allowBalancePay || insufficientBalance"
          @click="payBalance"
        >
          <Wallet class="size-4" /> 使用余额购买
        </AppButton>
      </div>

      <div v-if="hasStripe || hasCreem || hasWaffoPancake || hasEpay" class="space-y-3">
        <p class="text-xs text-muted-foreground">或选择在线支付方式</p>
        <div class="grid grid-cols-2 gap-2 sm:flex">
          <AppButton v-if="hasStripe" variant="outline" class="flex-1" :loading="paying" :disabled="limitReached" @click="payStripe">
            Stripe
          </AppButton>
          <AppButton v-if="hasCreem" variant="outline" class="flex-1" :loading="paying" :disabled="limitReached" @click="payCreem">
            Creem
          </AppButton>
          <AppButton v-if="hasWaffoPancake" variant="outline" class="flex-1" :loading="paying" :disabled="limitReached" @click="payWaffoPancake">
            Waffo Pancake
          </AppButton>
        </div>
        <div v-if="hasEpay" class="flex gap-2">
          <AppSelect v-model="selectedEpayMethod" :options="epayOptions" placeholder="选择支付渠道" class="flex-1" />
          <AppButton :loading="paying" :disabled="limitReached || !selectedEpayMethod" @click="payEpay">支付</AppButton>
        </div>
      </div>
    </div>
  </AppDialog>
</template>
