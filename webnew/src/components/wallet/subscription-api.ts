/** 订阅套餐相关的 API 与类型。 */
import { api, type ApiResponse } from '@/lib/api'
import { getCurrencyConfig } from '@/lib/currency'

export interface SubscriptionPlan {
  id: number
  title: string
  subtitle?: string
  price_amount: number
  currency?: string
  duration_unit?: 'year' | 'month' | 'day' | 'hour' | 'custom'
  duration_value?: number
  custom_seconds?: number
  quota_reset_period?: 'never' | 'daily' | 'weekly' | 'monthly' | 'custom'
  quota_reset_custom_seconds?: number
  enabled?: boolean
  sort_order?: number
  allow_balance_pay?: boolean
  allow_wallet_overflow?: boolean
  max_purchase_per_user?: number
  total_amount: number
  upgrade_group?: string
  downgrade_group?: string
  stripe_price_id?: string
  creem_product_id?: string
  waffo_pancake_product_id?: string
}

export interface PlanRecord {
  plan: SubscriptionPlan
}

export interface UserSubscription {
  id: number
  user_id?: number
  plan_id: number
  status: string
  source?: string
  start_time: number
  end_time: number
  amount_total: number
  amount_used: number
  next_reset_time?: number
}

export interface UserSubscriptionRecord {
  subscription: UserSubscription
}

export interface SelfSubscriptionData {
  billing_preference: string
  subscriptions: UserSubscriptionRecord[]
  all_subscriptions: UserSubscriptionRecord[]
}

export interface SubscriptionPayData {
  pay_link?: string
  checkout_url?: string
  session_id?: string
  expires_at?: number | string
  order_id?: string
  token?: string
  token_expires_at?: number | string
  url?: string
  [key: string]: unknown
}

export async function getPublicPlans() {
  return api.get<ApiResponse<PlanRecord[]>>('/api/subscription/plans')
}

export async function getSelfSubscriptionFull() {
  return api.get<ApiResponse<SelfSubscriptionData>>('/api/subscription/self')
}

export async function updateBillingPreference(preference: string) {
  return api.put<ApiResponse<{ billing_preference?: string }>>(
    '/api/subscription/self/preference',
    { billing_preference: preference }
  )
}

export function paySubscriptionStripe(planId: number) {
  return api.post<ApiResponse<SubscriptionPayData>>('/api/subscription/stripe/pay', {
    plan_id: planId,
  })
}

export function paySubscriptionCreem(planId: number) {
  return api.post<ApiResponse<SubscriptionPayData>>('/api/subscription/creem/pay', {
    plan_id: planId,
  })
}

export function paySubscriptionWaffoPancake(planId: number) {
  return api.post<ApiResponse<SubscriptionPayData>>('/api/subscription/waffo-pancake/pay', {
    plan_id: planId,
  })
}

export function paySubscriptionBalance(planId: number) {
  return api.post<ApiResponse<SubscriptionPayData>>('/api/subscription/balance/pay', {
    plan_id: planId,
  })
}

/** 易支付渠道返回的表单参数可能在 data 内，也可能在响应顶层。 */
export async function paySubscriptionEpay(planId: number, paymentMethod: string) {
  const res = await api.post<ApiResponse<SubscriptionPayData> & { url?: string }>(
    '/api/subscription/epay/pay',
    { plan_id: planId, payment_method: paymentMethod }
  )
  const payload = (res.data ?? {}) as SubscriptionPayData
  return { ...res, url: res.url || payload.url, form: payload }
}

export function formatPlanDuration(plan: Partial<SubscriptionPlan>): string {
  const unit = plan.duration_unit || 'month'
  const value = plan.duration_value || 1
  const labels: Record<string, string> = {
    year: '年',
    month: '个月',
    day: '天',
    hour: '小时',
    custom: '自定义（秒）',
  }
  if (unit === 'custom') {
    const seconds = plan.custom_seconds || 0
    if (seconds >= 86_400) return `${Math.floor(seconds / 86_400)} 天`
    if (seconds >= 3600) return `${Math.floor(seconds / 3600)} 小时`
    return `${seconds} 秒`
  }
  return `${value} ${labels[unit] || unit}`
}

export function formatResetPeriod(plan: Partial<SubscriptionPlan>): string {
  const period = plan.quota_reset_period || 'never'
  if (period === 'daily') return '每日'
  if (period === 'weekly') return '每周'
  if (period === 'monthly') return '每月'
  if (period === 'custom') {
    const seconds = Number(plan.quota_reset_custom_seconds || 0)
    if (seconds >= 86_400) return `${Math.floor(seconds / 86_400)} 天`
    if (seconds >= 3600) return `${Math.floor(seconds / 3600)} 小时`
    if (seconds >= 60) return `${Math.floor(seconds / 60)} 分钟`
    return `${seconds} 秒`
  }
  return '不重置'
}

/** 余额购买所需额度（price_amount 为 USD，按当前额度基准换算）。 */
export function balanceCostForPlan(plan: SubscriptionPlan): number {
  const quotaPerUnit = getCurrencyConfig().quotaPerUnit || 500_000
  return Math.max(0, Math.ceil(Number(plan.price_amount || 0) * quotaPerUnit))
}
