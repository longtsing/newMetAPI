<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toastFromError } from '@/lib/toast'

interface TopupRecord {
  id: number
  amount?: number
  money?: number | string
  trade_no?: string
  payment_method?: string
  create_time?: number
  complete_time?: number
  status?: string
}

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const rows = ref<TopupRecord[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const keyword = ref('')
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: { items?: TopupRecord[]; total?: number } }>('/api/user/topup/self', {
      p: page.value,
      page_size: pageSize.value,
      keyword: keyword.value.trim() || undefined,
    })
    rows.value = res.data?.items ?? []
    total.value = res.data?.total ?? rows.value.length
  } catch (error) {
    rows.value = []
    total.value = 0
    toastFromError(error, '加载支付记录失败')
  } finally {
    loading.value = false
  }
}

function statusText(status?: string) {
  if (status === 'success') return '已完成'
  if (status === 'pending') return '处理中'
  if (status === 'expired') return '已过期'
  return status || '—'
}

watch([() => props.modelValue, page], ([value]) => {
  if (value) void load()
})
</script>

<template>
  <AppDialog v-model="open" title="支付记录" size="lg" description="查看在线充值与兑换记录。">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-52 flex-1">
        <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <AppInput v-model="keyword" size="sm" placeholder="搜索订单号" class="pl-8" @keyup.enter="page = 1; load()" />
      </div>
      <AppButton size="sm" variant="outline" :loading="loading" @click="load">刷新</AppButton>
    </div>

    <div class="mt-4 overflow-x-auto rounded-lg border border-border">
      <table class="w-full min-w-[700px] border-collapse text-sm">
        <thead>
          <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
            <th class="px-3 py-2 text-left font-medium">订单号</th>
            <th class="px-3 py-2 text-left font-medium">方式</th>
            <th class="px-3 py-2 text-right font-medium">额度</th>
            <th class="px-3 py-2 text-right font-medium">金额</th>
            <th class="px-3 py-2 text-left font-medium">状态</th>
            <th class="px-3 py-2 text-left font-medium">时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="6" class="px-3 py-8 text-center text-xs text-muted-foreground">正在加载…</td>
          </tr>
          <tr v-for="row in rows" :key="row.id" class="border-t border-border/70">
            <td class="px-3 py-2 font-mono text-[11px]">{{ row.trade_no || `#${row.id}` }}</td>
            <td class="px-3 py-2 text-xs text-muted-foreground">{{ row.payment_method || '—' }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ row.amount ?? '—' }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ row.money ?? '—' }}</td>
            <td class="px-3 py-2 text-xs">{{ statusText(row.status) }}</td>
            <td class="px-3 py-2 text-[11px] text-muted-foreground">{{ formatDateTime(row.complete_time || row.create_time) }}</td>
          </tr>
          <tr v-if="!loading && !rows.length">
            <td colspan="6" class="px-3 py-10 text-center text-xs text-muted-foreground">暂无支付记录。</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-3 flex items-center justify-between text-xs text-muted-foreground">
      <span>共 {{ total }} 条</span>
      <div class="flex items-center gap-2">
        <AppButton size="sm" variant="outline" :disabled="page <= 1" @click="page--">上一页</AppButton>
        <span>{{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span>
        <AppButton size="sm" variant="outline" :disabled="page * pageSize >= total" @click="page++">下一页</AppButton>
      </div>
    </div>
  </AppDialog>
</template>
