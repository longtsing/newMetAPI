<script setup lang="ts">
import { computed, ref } from 'vue'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { formatQuota } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const auth = useAuthStore()
const amount = ref('')
const saving = ref(false)
const available = computed(() => auth.user?.aff_quota ?? 0)

async function transfer() {
  const value = Number(amount.value)
  if (!Number.isFinite(value) || value <= 0) {
    toast.error('请输入有效的转入额度')
    return
  }
  if (value > available.value) {
    toast.error('转入额度不能超过待提现返利')
    return
  }
  saving.value = true
  try {
    await api.post('/api/user/aff_transfer', { quota: Math.floor(value) })
    toast.success('返利已转入余额')
    await auth.fetchSelf()
    amount.value = ''
    open.value = false
  } catch (error) {
    toastFromError(error, '转入失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog v-model="open" title="返利转入" size="sm" description="将可提现返利转入账号余额。">
    <div class="space-y-3">
      <div class="rounded-lg border border-border px-3 py-2 text-sm">
        可转入额度：<span class="font-semibold tabular-nums">{{ formatQuota(available) }}</span>
      </div>
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">转入额度</span>
        <input v-model="amount" type="number" min="1" :max="Math.floor(available)" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <button class="text-xs text-primary hover:underline" @click="amount = String(Math.floor(available))">全部转入</button>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton :loading="saving" @click="transfer">确认转入</AppButton>
    </template>
  </AppDialog>
</template>
