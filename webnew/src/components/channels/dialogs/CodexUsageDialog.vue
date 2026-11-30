<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  getCodexResetCredits,
  getCodexUsage,
  resetCodexUsage,
  type CodexUsageResult,
} from '../channelApi'
import { copyText } from '@/lib/utils'
import AppButton from '@/components/ui/AppButton.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { toast, toastFromError } from '@/lib/toast'
import type { ChannelItem } from '@/types/channel'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
}>()

const loading = ref(false)
const response = ref<CodexUsageResult | null>(null)
const showRaw = ref(false)
const showCredits = ref(false)
const credits = ref<CodexUsageResult | null>(null)
const creditsLoading = ref(false)
const resetting = ref(false)

interface Window {
  used_percent?: number
  reset_at?: number
  reset_after_seconds?: number
  limit_window_seconds?: number
}

const payload = computed<Record<string, unknown>>(
  () => (response.value?.data && typeof response.value.data === 'object' ? response.value.data : {}) as Record<string, unknown>
)

const rateLimit = computed(() => (payload.value.rate_limit || {}) as Record<string, unknown>)
const primaryWindow = computed(() => (rateLimit.value.primary_window || null) as Window | null)
const secondaryWindow = computed(() => (rateLimit.value.secondary_window || null) as Window | null)

const planType = computed(() => String(payload.value.plan_type || rateLimit.value.plan_type || '-'))
const allowed = computed(() => rateLimit.value.allowed === true && rateLimit.value.limit_reached !== true)
const statusVariant = computed<'success' | 'danger' | 'info'>(() => {
  if (allowed.value) return 'success'
  if (Object.keys(rateLimit.value).length) return 'danger'
  return 'info'
})
const statusLabel = computed(() => {
  if (allowed.value) return '可用'
  if (Object.keys(rateLimit.value).length) return '受限'
  return '未知'
})

const creditsData = computed(() => (credits.value?.data && typeof credits.value.data === 'object' ? credits.value.data : {}) as Record<string, unknown>)
const availableCount = computed(() => {
  const v = creditsData.value.available_count ?? payload.value.rate_limit_reset_credits
  const n = typeof v === 'object' && v !== null ? (v as Record<string, unknown>).available_count : v
  return Number.isFinite(Number(n)) ? Number(n) : 0
})

const rawJson = computed(() =>
  JSON.stringify(
    {
      success: response.value?.success,
      message: response.value?.message,
      upstream_status: response.value?.upstream_status,
      data: response.value?.data,
    },
    null,
    2
  )
)

function percent(w: Window | null): number {
  const v = Number(w?.used_percent)
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0
}

function duration(seconds: unknown): string {
  const s = Number(seconds)
  if (!Number.isFinite(s) || s <= 0) return '-'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  if (h) return `${h}小时 ${m}分`
  if (m) return `${m}分 ${sec}秒`
  return `${sec}秒`
}

function resetAt(ts: unknown): string {
  const n = Number(ts)
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toLocaleString() : '-'
}

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) return
    response.value = null
    credits.value = null
    showRaw.value = false
    showCredits.value = false
    void load()
  }
)

function close() {
  emit('update:modelValue', false)
}

async function load() {
  if (!props.channel) return
  loading.value = true
  try {
    response.value = await getCodexUsage(props.channel.id)
  } catch (error) {
    toastFromError(error, '获取 Codex 用量失败')
  } finally {
    loading.value = false
  }
}

async function loadCredits() {
  if (!props.channel || creditsLoading.value) return
  creditsLoading.value = true
  try {
    credits.value = await getCodexResetCredits(props.channel.id)
  } catch (error) {
    toastFromError(error, '获取重置额度失败')
  } finally {
    creditsLoading.value = false
  }
}

function toggleCredits(open: boolean) {
  showCredits.value = open
  if (open) void loadCredits()
}

async function reset() {
  if (!props.channel || resetting.value || availableCount.value <= 0) return
  resetting.value = true
  try {
    await resetCodexUsage(props.channel.id)
    toast.success('已重置用量窗口')
    await load()
    await loadCredits()
  } catch (error) {
    toastFromError(error, '重置用量失败')
  } finally {
    resetting.value = false
  }
}

async function copyRaw() {
  if (await copyText(rawJson.value)) toast.success('已复制原始 JSON')
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`Codex 账户与用量 · ${channel?.name || ''}`"
    description="查看 Codex 渠道的账户状态、速率限制窗口与重置额度。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">加载中…</div>
      <template v-else-if="response">
        <div v-if="response.success === false" class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {{ response.message || '获取用量失败' }}
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded-lg border border-border p-2">
            <p class="text-[11px] text-muted-foreground">账户类型</p>
            <p class="mt-1 text-sm font-medium">{{ planType }}</p>
          </div>
          <div class="rounded-lg border border-border p-2">
            <p class="text-[11px] text-muted-foreground">状态</p>
            <p class="mt-1"><AppBadge :variant="statusVariant">{{ statusLabel }}</AppBadge></p>
          </div>
          <div class="rounded-lg border border-border p-2">
            <p class="text-[11px] text-muted-foreground">HTTP 状态</p>
            <p class="mt-1 text-sm font-medium">{{ response.upstream_status ?? '-' }}</p>
          </div>
          <div class="rounded-lg border border-border p-2">
            <p class="text-[11px] text-muted-foreground">可用重置次数</p>
            <p class="mt-1 text-sm font-medium">{{ availableCount }}</p>
          </div>
        </div>

        <div v-if="payload.email" class="text-xs text-muted-foreground">邮箱：{{ payload.email }}</div>

        <div class="space-y-2">
          <p class="text-xs font-semibold">基础速率限制</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div v-for="(w, label) in { '5 小时窗口': primaryWindow, '每周窗口': secondaryWindow }" :key="label" class="rounded-lg border border-border p-3">
              <div class="flex items-center justify-between text-xs">
                <span class="font-medium">{{ label }}</span>
                <span class="tabular-nums font-semibold">{{ percent(w) }}%</span>
              </div>
              <div class="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full bg-primary" :style="{ width: `${percent(w)}%` }" />
              </div>
              <p class="mt-2 text-[11px] text-muted-foreground">重置时间：{{ resetAt(w?.reset_at) }} · 剩余 {{ duration(w?.reset_after_seconds) }}</p>
            </div>
          </div>
        </div>

        <div class="overflow-hidden rounded-lg border border-border">
          <button class="flex w-full items-center justify-between bg-muted/30 px-3 py-2 text-xs font-medium" @click="toggleCredits(!showCredits)">
            <span>重置额度（可用 {{ availableCount }}）</span>
            <span>{{ showCredits ? '收起' : '展开' }}</span>
          </button>
          <div v-if="showCredits" class="space-y-2 p-3">
            <div v-if="creditsLoading" class="py-4 text-center text-xs text-muted-foreground">加载中…</div>
            <template v-else>
              <p class="text-[11px] text-muted-foreground">已获得 {{ creditsData.total_earned_count ?? '-' }} 次重置额度。</p>
              <AppButton size="sm" variant="destructive" :disabled="availableCount <= 0" :loading="resetting" @click="reset">
                使用一次重置额度
              </AppButton>
            </template>
          </div>
        </div>

        <div class="overflow-hidden rounded-lg border border-border">
          <button class="flex w-full items-center justify-between bg-muted/30 px-3 py-2 text-xs font-medium" @click="showRaw = !showRaw">
            <span>原始 JSON</span>
            <span>{{ showRaw ? '收起' : '展开' }}</span>
          </button>
          <div v-if="showRaw" class="p-3">
            <div class="mb-2 flex justify-end">
              <AppButton size="sm" variant="outline" @click="copyRaw">复制</AppButton>
            </div>
            <pre class="max-h-[40vh] overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-2 text-[11px]">{{ rawJson }}</pre>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">关闭</AppButton>
      <AppButton variant="outline" :loading="loading" @click="load">刷新</AppButton>
    </template>
  </AppDialog>
</template>
