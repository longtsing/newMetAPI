export interface PaymentMethod {
  name: string
  type: string
  color?: string
  min_topup?: number
  icon?: string
}

export interface CreemProduct {
  name: string
  productId: string
  price: number
  quota: number
  currency: 'USD' | 'EUR'
}

export interface TopupInfo {
  enable_online_topup?: boolean
  enable_stripe_topup?: boolean
  enable_creem_topup?: boolean
  enable_waffo_topup?: boolean
  enable_waffo_pancake_topup?: boolean
  enable_redemption?: boolean
  pay_methods?: PaymentMethod[]
  min_topup?: number
  stripe_min_topup?: number
  amount_options?: number[]
  discount?: Record<string, number>
  creem_products?: CreemProduct[]
  waffo_pay_methods?: { name: string; icon?: string }[]
  topup_link?: string
  payment_compliance_confirmed?: boolean
}

function isSafari(): boolean {
  if (typeof navigator === 'undefined') return false
  return navigator.userAgent.includes('Safari') && !navigator.userAgent.includes('Chrome')
}

/** 非 Stripe 支付渠道通过动态表单跳转到支付网关。 */
export function submitPaymentForm(url: string, params: Record<string, unknown>) {
  const form = document.createElement('form')
  form.action = url
  form.method = 'POST'
  if (!isSafari()) form.target = '_blank'

  Object.entries(params).forEach(([key, value]) => {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = key
    input.value = String(value)
    form.appendChild(input)
  })

  document.body.appendChild(form)
  form.submit()
  document.body.removeChild(form)
}

function parseArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function parseObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

/** 后端可能把数组/对象字段序列化为 JSON 字符串，这里统一归一化。 */
export function normalizeTopupInfo(raw: unknown): TopupInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as Record<string, unknown>
  const discount = parseObject(source.discount)
  return {
    ...source,
    pay_methods: parseArray(source.pay_methods) as PaymentMethod[],
    amount_options: parseArray(source.amount_options).map(Number).filter(Number.isFinite),
    waffo_pay_methods: parseArray(source.waffo_pay_methods) as { name: string; icon?: string }[],
    creem_products: parseArray(source.creem_products) as CreemProduct[],
    discount: Object.fromEntries(
      Object.entries(discount).map(([key, value]) => [key, Number(value)])
    ) as Record<string, number>,
  } as TopupInfo
}

export function presetAmounts(info: TopupInfo | null): { value: number; discount: number }[] {
  if (!info) return []
  if (info.amount_options?.length) {
    return info.amount_options.map((value) => ({
      value,
      discount: Number(info.discount?.[String(value)] ?? 1),
    }))
  }
  const min = info.min_topup || 10
  return [1, 2, 5, 10].map((multiplier) => ({ value: min * multiplier, discount: 1 }))
}

export function minTopupAmount(info: TopupInfo | null, methodType?: string): number {
  if (!info) return 1
  if (methodType === 'stripe') return info.stripe_min_topup || 1
  return info.min_topup || 1
}
