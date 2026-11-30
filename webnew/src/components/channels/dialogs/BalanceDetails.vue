<script setup lang="ts">
import { computed } from 'vue'

import type { BalanceDetail, BalanceResult } from '../channelTypes'

const props = defineProps<{
  detail: BalanceDetail | null
  updatedTime?: number
  compact?: boolean
}>()

function formatAmount(value: number | null | undefined, currency?: string | null): string {
  if (value == null || !Number.isFinite(value)) return '-'
  const symbol = currency && currency.trim().toUpperCase() !== 'USD' ? `${currency} ` : '$'
  const digits = Math.abs(value) < 1 ? 4 : 2
  return `${symbol}${value.toFixed(digits)}`
}

function windowName(name: string | Record<string, string>): string {
  if (typeof name === 'string') return name
  const values = Object.values(name)
  return values[0] || '-'
}

function windowUsage(used: number, limit: number): string {
  if (!Number.isFinite(limit) || limit <= 0) return `${used} / ∞`
  const percent = Math.round((used / limit) * 100)
  return `${used} / ${limit} (${percent}%)`
}

function resetAt(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return '-'
  return new Date(ts * 1000).toLocaleString()
}

const keys = computed<Array<[string, BalanceResult]>>(() => {
  if (!props.detail?.keys) return []
  return Object.entries(props.detail.keys)
})
</script>

<template>
  <div v-if="detail" class="space-y-1.5 text-[11px]">
    <div v-if="detail.unlimited" class="font-medium text-success">余额不限量</div>
    <div v-else-if="detail.amount != null" class="font-medium">
      余额：{{ formatAmount(detail.amount, detail.currency) }}
    </div>
    <div v-if="detail.error" class="text-destructive">上次查询错误：{{ detail.error }}</div>

    <div v-if="detail.windows?.length" class="space-y-1">
      <div v-for="(w, i) in detail.windows" :key="i" class="rounded bg-muted/40 px-2 py-1">
        <div class="flex justify-between gap-2">
          <span class="truncate font-medium">{{ windowName(w.name) }}</span>
          <span class="tabular-nums">{{ windowUsage(w.used, w.limit) }}</span>
        </div>
        <div v-if="w.resetAt" class="text-muted-foreground">重置于 {{ resetAt(w.resetAt) }}</div>
      </div>
    </div>

    <div v-if="keys.length" class="space-y-1">
      <p class="font-medium">多密钥余额：</p>
      <div v-for="[keyIndex, result] in keys" :key="keyIndex" class="rounded bg-muted/40 px-2 py-1">
        <span class="font-mono text-muted-foreground">#{{ Number(keyIndex) + 1 }}</span>
        <span class="ml-2">{{ formatAmount(result.amount, result.currency) }}</span>
        <span v-if="result.error" class="ml-2 text-destructive">{{ result.error }}</span>
      </div>
    </div>

    <div v-if="updatedTime" class="text-muted-foreground">更新于 {{ resetAt(updatedTime) }}</div>
  </div>
  <div v-else class="text-[11px] text-muted-foreground">暂无余额明细</div>
</template>
