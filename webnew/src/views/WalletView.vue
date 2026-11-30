<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Coins, CreditCard, Gift, History, Link2, Ticket, Wallet } from 'lucide-vue-next'

import AffiliateTransferDialog from '@/components/wallet/AffiliateTransferDialog.vue'
import BillingHistoryDialog from '@/components/wallet/BillingHistoryDialog.vue'
import SubscriptionPlansCard from '@/components/wallet/SubscriptionPlansCard.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatLocalCurrencyAmount, getCurrencyConfig } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import {
  minTopupAmount,
  normalizeTopupInfo,
  presetAmounts,
  submitPaymentForm,
  type TopupInfo,
} from '@/lib/payment'
import { copyText } from '@/lib/utils'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const code = ref('')
const redeeming = ref(false)
const affCodeRemote = ref('')
const topupInfo = ref<TopupInfo | null>(null)
const amount = ref('')
const paymentMethod = ref('')
const waffoMethodIndex = ref(0)
const payable = ref('')
const calculating = ref(false)
const paying = ref(false)
const complianceAccepted = ref(false)
const confirmOpen = ref(false)
const historyOpen = ref(false)
const transferOpen = ref(false)

const quota = computed(() => auth.user?.quota ?? 0)
const usedQuota = computed(() => auth.user?.used_quota ?? 0)
const requestCount = computed(() => auth.user?.request_count ?? 0)
const affCode = computed(() => affCodeRemote.value || auth.user?.aff_code || '')
const affCount = computed(() => auth.user?.aff_count ?? 0)
const affQuota = computed(() => auth.user?.aff_quota ?? 0)
const redemptionEnabled = computed(() => topupInfo.value?.enable_redemption !== false)

const affLink = computed(() =>
  affCode.value ? `${window.location.origin}/sign-up?aff=${affCode.value}` : ''
)

interface MethodOption {
  value: string
  label: string
  kind: 'regular' | 'stripe' | 'creem' | 'waffo' | 'waffo-pancake'
  type?: string
  productId?: string
}

const paymentOptions = computed<MethodOption[]>(() => {
  const info = topupInfo.value
  if (!info) return []
  const options: MethodOption[] = []
  ;(info.pay_methods ?? []).forEach((method) => {
    options.push({
      value: `pay:${method.type}`,
      label: method.name || method.type,
      kind: 'regular',
      type: method.type,
    })
  })
  if (info.enable_stripe_topup) {
    options.push({ value: 'stripe', label: 'Stripe', kind: 'stripe', type: 'stripe' })
  }
  ;(info.creem_products ?? []).forEach((product) => {
    options.push({
      value: `creem:${product.productId}`,
      label: `${product.name} · $${product.price}`,
      kind: 'creem',
      productId: product.productId,
    })
  })
  if (info.enable_waffo_topup) {
    options.push({ value: 'waffo', label: 'Waffo', kind: 'waffo', type: 'waffo' })
  }
  if (info.enable_waffo_pancake_topup) {
    options.push({ value: 'waffo-pancake', label: 'Waffo Pancake', kind: 'waffo-pancake', type: 'waffo-pancake' })
  }
  return options
})

const selectedMethod = computed(() => paymentOptions.value.find((item) => item.value === paymentMethod.value))
const amounts = computed(() => presetAmounts(topupInfo.value))
/** 充值档位的等值本币展示（displayValue = 额度 × 汇率）。 */
function presetLocalValue(value: number): string {
  const config = getCurrencyConfig()
  const rate = config.quotaDisplayType === 'USD' ? 1 : config.usdExchangeRate
  return formatLocalCurrencyAmount(value * rate, { digitsLarge: 2, digitsSmall: 2, abbreviate: false })
}
/** 后端返回的是本币应付金额，只加符号不做换算。 */
function payableText(value: string): string {
  if (!value || value === '—' || !Number.isFinite(Number(value))) return value || '—'
  return formatLocalCurrencyAmount(Number(value), { digitsLarge: 2, digitsSmall: 2, abbreviate: false })
}
const minAmount = computed(() => minTopupAmount(topupInfo.value, selectedMethod.value?.type))
const hasOnlineTopup = computed(() => paymentOptions.value.length > 0)
const complianceRequired = computed(() => topupInfo.value?.payment_compliance_confirmed === false)

function amountEndpoint(): string | null {
  const kind = selectedMethod.value?.kind
  if (kind === 'stripe') return '/api/user/stripe/amount'
  if (kind === 'waffo') return '/api/user/waffo/amount'
  if (kind === 'waffo-pancake') return '/api/user/waffo-pancake/amount'
  if (kind === 'regular') return '/api/user/amount'
  return null
}

function formatPayable(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const candidate = record.total ?? record.amount ?? record.money ?? record.price
    if (candidate !== undefined) return String(candidate)
  }
  return '—'
}

async function calculatePayable() {
  const endpoint = amountEndpoint()
  const value = Number(amount.value)
  if (!endpoint || !Number.isFinite(value) || value <= 0) {
    payable.value = ''
    return
  }
  calculating.value = true
  try {
    const res = await api.post<{ success?: boolean; data?: unknown }>(endpoint, { amount: Math.floor(value) })
    payable.value = formatPayable(res.data)
  } catch {
    payable.value = ''
  } finally {
    calculating.value = false
  }
}

let calculateTimer: number | undefined
watch([amount, paymentMethod], () => {
  window.clearTimeout(calculateTimer)
  calculateTimer = window.setTimeout(() => void calculatePayable(), 350)
})

function chooseAmount(value: number) {
  amount.value = String(Math.floor(value))
}

function pay() {
  const method = selectedMethod.value
  if (!method) return
  if (complianceRequired.value && !complianceAccepted.value) {
    toast.error('请先确认支付合规条款')
    return
  }
  const value = Number(amount.value)
  if (method.kind !== 'creem' && (!Number.isFinite(value) || value < minAmount.value)) {
    toast.error(`最低充值额度为 ${minAmount.value}`)
    return
  }
  confirmOpen.value = true
}

async function confirmPay() {
  const method = selectedMethod.value
  if (!method) return
  const value = Number(amount.value)
  confirmOpen.value = false
  paying.value = true
  try {
    if (method.kind === 'creem') {
      const res = await api.post<{ success?: boolean; message?: string; data?: { checkout_url?: string } }>(
        '/api/user/creem/pay',
        { product_id: method.productId, payment_method: 'creem' }
      )
      const url = res.data?.checkout_url
      if (!url) throw new Error(res.message || '未返回支付链接')
      window.open(url, '_blank', 'noopener')
    } else if (method.kind === 'stripe') {
      const res = await api.post<{ success?: boolean; message?: string; data?: { pay_link?: string } }>(
        '/api/user/stripe/pay',
        { amount: Math.floor(value), payment_method: 'stripe' }
      )
      const url = res.data?.pay_link
      if (!url) throw new Error(res.message || '未返回支付链接')
      window.open(url, '_blank', 'noopener')
    } else if (method.kind === 'waffo') {
      const res = await api.post<{ success?: boolean; message?: string; data?: { payment_url?: string } | string }>(
        '/api/user/waffo/pay',
        { amount: Math.floor(value), pay_method_index: waffoMethodIndex.value }
      )
      const url = typeof res.data === 'string' ? res.data : res.data?.payment_url
      if (!url) throw new Error(res.message || '未返回支付链接')
      window.open(url, '_blank', 'noopener')
    } else if (method.kind === 'waffo-pancake') {
      const res = await api.post<{ success?: boolean; message?: string; data?: { checkout_url?: string } | string }>(
        '/api/user/waffo-pancake/pay',
        { amount: Math.floor(value) }
      )
      const url = typeof res.data === 'string' ? res.data : res.data?.checkout_url
      if (!url) throw new Error(res.message || '未返回支付链接')
      window.open(url, '_blank', 'noopener')
    } else {
      const res = await api.post<{
        success?: boolean
        message?: string
        url?: string
        data?: Record<string, unknown>
      }>('/api/user/pay', { amount: Math.floor(value), payment_method: method.type })
      if (!res.url) throw new Error(res.message || '未返回支付地址')
      if (res.data && Object.keys(res.data).length) submitPaymentForm(res.url, res.data)
      else window.open(res.url, '_blank', 'noopener')
    }
    toast.success('已跳转支付页面，完成后额度会自动到账')
  } catch (error) {
    toastFromError(error, '发起支付失败')
  } finally {
    paying.value = false
  }
}

onMounted(async () => {
  try {
    const [affRes, infoRes] = await Promise.all([
      api.get<{ success: boolean; data?: string }>('/api/user/aff'),
      api.get<{ success?: boolean; data?: unknown }>('/api/user/topup/info'),
    ])
    if (typeof affRes.data === 'string') affCodeRemote.value = affRes.data
    topupInfo.value = normalizeTopupInfo(infoRes.data)
    if (paymentOptions.value.length && !paymentMethod.value) {
      paymentMethod.value = paymentOptions.value[0].value
    }
  } catch {
    // 钱包页在接口不可用时仍展示余额
  }
})

async function redeem() {
  if (!redemptionEnabled.value) {
    toast.error('当前站点未开启兑换码充值')
    return
  }
  if (!code.value.trim()) {
    toast.error('请输入兑换码')
    return
  }
  redeeming.value = true
  try {
    const res = await api.post<{ success: boolean; message?: string; data?: number }>('/api/user/topup', {
      key: code.value.trim(),
    })
    toast.success(res.message || '兑换成功')
    code.value = ''
    await auth.fetchSelf()
  } catch (error) {
    toastFromError(error, '兑换失败')
  } finally {
    redeeming.value = false
  }
}

async function copyAff() {
  const ok = await copyText(affLink.value)
  if (ok) toast.success('邀请链接已复制')
  else toast.error('复制失败')
}

function openTopupLink() {
  if (topupInfo.value?.topup_link) window.open(topupInfo.value.topup_link, '_blank', 'noopener')
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="钱包" description="余额、在线充值、兑换码与合作返利" :icon="Wallet">
      <template #actions>
        <AppButton size="sm" variant="outline" @click="historyOpen = true">
          <History class="size-3.5" /> 支付记录
        </AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 sm:grid-cols-3">
      <AppCard>
        <p class="text-xs text-muted-foreground">当前余额</p>
        <p class="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{{ formatQuota(quota) }}</p>
        <p class="mt-1 text-[11px] text-muted-foreground">剩余额度</p>
      </AppCard>
      <AppCard>
        <p class="text-xs text-muted-foreground">累计消费</p>
        <p class="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{{ formatQuota(usedQuota) }}</p>
        <router-link to="/usage-logs" class="mt-3 inline-block text-xs text-primary hover:underline">
          查看消费明细
        </router-link>
      </AppCard>
      <AppCard>
        <p class="text-xs text-muted-foreground">API Requests</p>
        <p class="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{{ formatNumber(requestCount) }}</p>
        <p class="mt-1 text-[11px] text-muted-foreground">累计请求次数</p>
      </AppCard>
    </div>

    <AppCard>
      <div class="flex items-center gap-2">
        <Ticket class="size-4 text-primary" />
        <p class="text-sm font-semibold">兑换码充值</p>
      </div>
      <p class="mt-1 text-xs text-muted-foreground">输入管理员发放的兑换码，额度将实时到账。</p>
      <div class="mt-4 flex flex-col gap-2 sm:flex-row">
        <AppInput v-model="code" placeholder="请输入兑换码" class="flex-1" :disabled="!redemptionEnabled" />
        <AppButton :loading="redeeming" :disabled="!redemptionEnabled" @click="redeem">
          <Coins class="size-4" /> 立即兑换
        </AppButton>
      </div>
      <p v-if="!redemptionEnabled" class="mt-2 text-[11px] text-warning">
        当前站点未开启兑换码充值。
      </p>
    </AppCard>

    <AppCard v-if="hasOnlineTopup">
      <div class="flex items-center gap-2">
        <CreditCard class="size-4 text-primary" />
        <p class="text-sm font-semibold">在线充值</p>
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-3">
        <div class="lg:col-span-2 space-y-4">
          <div>
            <p class="mb-2 text-xs font-medium">选择支付方式</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="method in paymentOptions"
                :key="method.value"
                class="rounded-lg border px-3 py-2 text-xs transition-colors"
                :class="paymentMethod === method.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                @click="paymentMethod = method.value"
              >
                {{ method.label }}
              </button>
            </div>
          </div>

          <div v-if="selectedMethod?.kind === 'waffo' && topupInfo?.waffo_pay_methods?.length" class="space-y-2">
            <p class="text-xs font-medium">Waffo 支付渠道</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="(method, index) in topupInfo.waffo_pay_methods"
                :key="method.name"
                class="rounded-lg border px-3 py-1.5 text-xs"
                :class="waffoMethodIndex === index ? 'border-primary text-primary' : 'border-border text-muted-foreground'"
                @click="waffoMethodIndex = index"
              >
                {{ method.name }}
              </button>
            </div>
          </div>

          <div v-if="selectedMethod?.kind !== 'creem'">
            <p class="mb-2 text-xs font-medium">充值额度</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="option in amounts"
                :key="option.value"
                class="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                @click="chooseAmount(option.value)"
              >
                {{ option.value }}
                <span class="ml-1 text-[10px] text-muted-foreground">≈ {{ presetLocalValue(option.value) }}</span>
                <span v-if="option.discount && option.discount < 1" class="ml-1 text-[10px]">
                  {{ (option.discount * 10).toFixed(1) }} 折
                </span>
              </button>
            </div>
            <div class="mt-3 flex items-center gap-2">
              <AppInput v-model="amount" type="number" :min="minAmount" :placeholder="`最少 ${minAmount}`" class="max-w-xs" />
              <span class="text-xs text-muted-foreground">额度</span>
            </div>
          </div>
        </div>

        <div class="rounded-xl border border-border bg-muted/30 p-4">
          <p class="text-xs text-muted-foreground">应付金额</p>
          <p class="mt-2 text-2xl font-semibold tabular-nums">
            {{ selectedMethod?.kind === 'creem' ? selectedMethod.label.split(' · ')[1] : payableText(payable) }}
          </p>
          <p v-if="calculating" class="mt-1 text-[11px] text-muted-foreground">正在计算…</p>
          <p v-else-if="selectedMethod?.kind !== 'creem'" class="mt-1 text-[11px] text-muted-foreground">
            以支付网关最终金额为准
          </p>
          <label v-if="complianceRequired" class="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <input v-model="complianceAccepted" type="checkbox" class="mt-0.5" />
            我已阅读并同意支付合规条款
          </label>
          <AppButton v-if="topupInfo?.topup_link" variant="outline" size="sm" block class="mt-3" @click="openTopupLink">
            购买兑换码
          </AppButton>
          <AppButton class="mt-3" block :loading="paying" @click="pay">立即支付</AppButton>
        </div>
      </div>
    </AppCard>

    <SubscriptionPlansCard
      :topup-info="topupInfo"
      :user-quota="quota"
      @purchased="auth.fetchSelf()"
    />

    <div class="grid gap-4 lg:grid-cols-2">
      <div class="card-surface p-5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Gift class="size-4 text-primary" />
            <p class="text-sm font-semibold">邀请返利</p>
          </div>
          <AppButton size="sm" variant="outline" :disabled="affQuota <= 0" @click="transferOpen = true">
            转入余额
          </AppButton>
        </div>
        <div class="mt-4 grid grid-cols-3 gap-3 text-center">
          <div class="rounded-xl bg-muted/50 px-2 py-3">
            <p class="text-lg font-semibold tabular-nums">{{ formatNumber(affCount) }}</p>
            <p class="text-[11px] text-muted-foreground">邀请人数</p>
          </div>
          <div class="rounded-xl bg-muted/50 px-2 py-3">
            <p class="text-lg font-semibold tabular-nums">{{ formatQuota(affQuota) }}</p>
            <p class="text-[11px] text-muted-foreground">待提现返利</p>
          </div>
          <div class="rounded-xl bg-muted/50 px-2 py-3">
            <p class="text-lg font-semibold tabular-nums">{{ formatQuota(auth.user?.aff_history_quota) }}</p>
            <p class="text-[11px] text-muted-foreground">历史返利</p>
          </div>
        </div>
        <div class="mt-4 space-y-2">
          <p class="text-[11px] text-muted-foreground">我的邀请码</p>
          <div class="flex gap-2">
            <AppInput :model-value="affCode || '暂未生成'" readonly />
            <AppButton variant="outline" :disabled="!affCode" @click="copyAff">
              <Link2 class="size-4" /> 复制链接
            </AppButton>
          </div>
        </div>
      </div>

      <div class="card-surface p-5">
        <p class="text-sm font-semibold">充值方式说明</p>
        <ul class="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
          <li>· 兑换码：由平台运营发放，适用于活动赠送与线下采购。</li>
          <li>· 在线支付：支付成功后额度自动到账，可在支付记录中核对。</li>
          <li>· 邀请返利：可随时将待提现返利转入余额使用。</li>
        </ul>
        <div class="mt-4 rounded-xl bg-accent/60 p-3 text-[11px] leading-relaxed">
          所有额度以展示货币计价，按实际 token 用量实时扣减，明细见「使用日志」。
        </div>
      </div>
    </div>

    <AppDialog v-model="confirmOpen" title="确认支付" size="sm" description="请核对充值信息后继续。">
      <div class="space-y-3 py-1">
        <div class="flex items-center justify-between">
          <span class="text-xs text-muted-foreground">支付方式</span>
          <span class="text-sm font-medium">{{ selectedMethod?.label || '—' }}</span>
        </div>
        <div class="flex items-center justify-between" v-if="selectedMethod?.kind !== 'creem'">
          <span class="text-xs text-muted-foreground">充值额度</span>
          <span class="text-sm font-medium tabular-nums">{{ presetLocalValue(Number(amount || 0)) }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-muted-foreground">应付金额</span>
          <span class="text-lg font-semibold tabular-nums">
            {{ selectedMethod?.kind === 'creem' ? (selectedMethod.label.split(' · ')[1] || '—') : payableText(payable) }}
          </span>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="confirmOpen = false">取消</AppButton>
        <AppButton :loading="paying" @click="confirmPay">确认并支付</AppButton>
      </template>
    </AppDialog>

    <BillingHistoryDialog v-model="historyOpen" />
    <AffiliateTransferDialog v-model="transferOpen" />
  </div>
</template>
