<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Sparkles } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import TurnstileWidget from './TurnstileWidget.vue'
import { api } from '@/lib/api'
import { formatQuota } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

interface CheckinRecord {
  checkin_date: string
  quota_awarded: number
}

interface CheckinStats {
  checked_in_today?: boolean
  total_checkins?: number
  total_quota?: number
  checkin_count?: number
  records?: CheckinRecord[]
}

const auth = useAuthStore()
const system = useSystemStore()
const stats = ref<CheckinStats>({})
const loading = ref(false)
const checking = ref(false)
const collapsed = ref(false)
const initialLoaded = ref(false)

const currentMonth = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const turnstileDialog = ref(false)
const turnstileWidgetKey = ref(0)

const monthStr = computed(() => {
  const date = currentMonth.value
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
})

const siteKey = computed(() =>
  String(system.status?.['turnstile_site_key'] ?? '')
)
const turnstileCheck = computed(() => system.status?.['turnstile_check'] === true)
const enabled = computed(() => system.status?.['checkin_enabled'] !== false)

const recordsMap = computed(() => {
  const map = new Map<string, number>()
  for (const record of stats.value.records ?? []) {
    if (!record?.checkin_date) continue
    map.set(record.checkin_date, Number(record.quota_awarded ?? 0))
  }
  return map
})

const monthlyQuota = computed(() =>
  [...recordsMap.value.values()].reduce((sum, value) => sum + value, 0)
)

const checkedToday = computed(() => stats.value.checked_in_today === true)

const todayString = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
})

const todayAward = computed(() => recordsMap.value.get(todayString.value))

/** 日历网格：包含上下月补位日期，非本月日期禁用。 */
const calendarDays = computed(() => {
  const date = currentMonth.value
  const year = date.getFullYear()
  const month = date.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const days: { key: string; day: number; dateStr: string; current: boolean }[] = []

  for (let i = 0; i < firstWeekday; i++) {
    const d = new Date(year, month, -firstWeekday + i + 1)
    days.push({
      key: `prev-${i}`,
      day: d.getDate(),
      dateStr: dateKey(d),
      current: false,
    })
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day)
    days.push({ key: `cur-${day}`, day, dateStr: dateKey(d), current: true })
  }
  const remaining = 7 - (days.length % 7)
  if (remaining < 7) {
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(year, month + 1, day)
      days.push({ key: `next-${day}`, day, dateStr: dateKey(d), current: false })
    }
  }
  return days
})

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: { enabled?: boolean; stats?: CheckinStats } }>(
      '/api/user/checkin',
      { month: monthStr.value }
    )
    stats.value = res.data?.stats ?? {}
  } catch {
    stats.value = {}
  } finally {
    loading.value = false
    if (!initialLoaded.value && !loading.value) {
      collapsed.value = checkedToday.value
      initialLoaded.value = true
    }
  }
}

function shouldTriggerTurnstile(message: string): boolean {
  if (!turnstileCheck.value) return false
  const normalized = (message || '').toLowerCase()
  return (
    normalized.includes('turnstile') ||
    normalized.includes('captcha') ||
    message.includes('人机') ||
    message.includes('验证')
  )
}

async function doCheckin(token?: string) {
  checking.value = true
  try {
    const params: Record<string, string> = {}
    if (token?.trim()) params.turnstile = token.trim()
    const res = await api.post<{
      success?: boolean
      message?: string
      data?: { quota_awarded?: number }
    }>('/api/user/checkin', undefined, { params })
    toast.success(`签到成功，获得 ${formatQuota(res.data?.quota_awarded ?? 0)}`)
    turnstileDialog.value = false
    await Promise.all([load(), auth.fetchSelf()])
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (!token && shouldTriggerTurnstile(message)) {
      if (!siteKey.value) {
        toast.error('已开启人机验证，但未配置 Turnstile Site Key')
        return
      }
      turnstileWidgetKey.value += 1
      turnstileDialog.value = true
      return
    }
    if (token && shouldTriggerTurnstile(message)) {
      turnstileWidgetKey.value += 1
      return
    }
    toastFromError(error, '签到失败')
  } finally {
    checking.value = false
  }
}

function onVerified(token: string) {
  void doCheckin(token)
}

function onTurnstileExpire() {
  turnstileWidgetKey.value += 1
}

function prevMonth() {
  currentMonth.value = new Date(
    currentMonth.value.getFullYear(),
    currentMonth.value.getMonth() - 1,
    1
  )
}

function nextMonth() {
  currentMonth.value = new Date(
    currentMonth.value.getFullYear(),
    currentMonth.value.getMonth() + 1,
    1
  )
}

watch(monthStr, () => void load())

onMounted(load)
</script>

<template>
  <div v-if="enabled" class="card-surface overflow-hidden">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-5">
      <button type="button" class="flex min-w-0 flex-1 items-start gap-3 text-left" @click="collapsed = !collapsed">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
          <CalendarDays class="size-5" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-center gap-2">
            <span class="text-base font-semibold">每日签到</span>
            <span v-if="checkedToday" class="inline-flex items-center gap-1 rounded-md bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
              <Sparkles class="size-3" /> 今日已签到
            </span>
            <ChevronDown v-if="collapsed" class="size-4 text-muted-foreground" />
            <ChevronUp v-else class="size-4 text-muted-foreground" />
          </span>
          <span class="mt-1 block text-xs text-muted-foreground">
            {{ checkedToday && todayAward !== undefined
              ? `今日 +${formatQuota(todayAward)}`
              : '每日签到可获得随机额度奖励' }}
          </span>
        </span>
      </button>
      <AppButton
        size="sm"
        class="w-full shrink-0 sm:w-auto"
        :loading="checking"
        :disabled="checkedToday || loading"
        @click="doCheckin()"
      >
        {{ checking ? '签到中…' : checkedToday ? '今日已签到' : '立即签到' }}
      </AppButton>
    </div>

    <template v-if="!collapsed">
      <div class="grid grid-cols-3 divide-x divide-border border-b border-border">
        <div class="px-2 py-3 text-center sm:px-4 sm:py-5">
          <p class="text-xl font-semibold tabular-nums sm:text-2xl">{{ stats.total_checkins ?? 0 }}</p>
          <p class="mt-0.5 text-[10px] text-muted-foreground sm:text-xs">累计签到</p>
        </div>
        <div class="px-2 py-3 text-center sm:px-4 sm:py-5">
          <p class="text-xl font-semibold tabular-nums sm:text-2xl">{{ formatQuota(monthlyQuota) }}</p>
          <p class="mt-0.5 text-[10px] text-muted-foreground sm:text-xs">本月奖励</p>
        </div>
        <div class="px-2 py-3 text-center sm:px-4 sm:py-5">
          <p class="text-xl font-semibold tabular-nums sm:text-2xl">{{ formatQuota(stats.total_quota ?? 0) }}</p>
          <p class="mt-0.5 text-[10px] text-muted-foreground sm:text-xs">累计奖励</p>
        </div>
      </div>

      <div class="space-y-3 p-4 sm:p-5">
        <div class="flex items-center justify-between">
          <h4 class="text-xs font-semibold sm:text-sm">{{ monthStr }}</h4>
          <div class="flex items-center gap-1">
            <AppButton variant="ghost" size="icon" title="上个月" @click="prevMonth">
              <ChevronLeft class="size-4" />
            </AppButton>
            <AppButton variant="ghost" size="icon" title="下个月" @click="nextMonth">
              <ChevronRight class="size-4" />
            </AppButton>
          </div>
        </div>

        <div class="grid grid-cols-7 gap-0.5 sm:gap-1">
          <div
            v-for="label in ['日', '一', '二', '三', '四', '五', '六']"
            :key="label"
            class="flex h-7 items-center justify-center text-[10px] font-medium text-muted-foreground sm:h-8 sm:text-xs"
          >
            {{ label }}
          </div>
          <div v-if="loading" class="col-span-7 py-6 text-center text-xs text-muted-foreground">加载中…</div>
          <template v-else>
            <div
              v-for="cell in calendarDays"
              :key="cell.key"
              class="flex flex-col items-center justify-center rounded-lg text-xs font-medium sm:text-sm"
              :class="[
                cell.current ? 'min-h-9 w-full sm:min-h-10' : 'min-h-9 w-full cursor-default text-muted-foreground/40 sm:min-h-10',
                cell.dateStr === todayString ? 'bg-primary text-primary-foreground' : '',
                cell.current && cell.dateStr !== todayString && recordsMap.has(cell.dateStr) ? 'font-semibold' : '',
              ]"
              :title="recordsMap.has(cell.dateStr) ? `已签到 +${formatQuota(recordsMap.get(cell.dateStr) ?? 0)}` : undefined"
            >
              <span class="tabular-nums">{{ cell.day }}</span>
              <span
                v-if="cell.current && recordsMap.has(cell.dateStr) && cell.dateStr !== todayString"
                class="mt-0.5 size-1 rounded-full bg-success"
              />
            </div>
          </template>
        </div>

        <p class="border-t border-border pt-3 text-center text-[11px] text-muted-foreground sm:text-xs">
          每天只能签到一次
        </p>
        <div class="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          <ul class="list-disc space-y-1 pl-5">
            <li>每日签到可获得随机额度奖励</li>
            <li>奖励将直接存入您的余额</li>
            <li>请勿重复签到，每天仅限一次</li>
          </ul>
        </div>
      </div>
    </template>
  </div>

  <div v-else class="card-surface p-5">
    <div class="flex items-center gap-2">
      <CalendarDays class="size-4 text-primary" />
      <p class="text-sm font-semibold">每日签到</p>
    </div>
    <p class="mt-4 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      当前站点未开启签到功能。
    </p>
  </div>

  <AppDialog
    v-model="turnstileDialog"
    title="安全验证"
    description="请完成安全验证后继续签到。"
    size="sm"
  >
    <div class="flex justify-center py-4">
      <TurnstileWidget
        :key="turnstileWidgetKey"
        :site-key="siteKey"
        @verify="onVerified"
        @expire="onTurnstileExpire"
      />
    </div>
  </AppDialog>
</template>
