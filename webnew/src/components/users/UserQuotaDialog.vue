<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { UserDetail } from '@/types/user'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import {
  formatLocalCurrencyAmount,
  formatQuotaWithCurrency,
  getCurrencyLabel,
  parseQuotaFromDisplay,
} from '@/lib/currency'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  user: UserDetail
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

type QuotaMode = 'add' | 'subtract' | 'override'
const mode = ref<QuotaMode>('add')
const amount = ref('')
const saving = ref(false)

const modeOptions: { value: QuotaMode; label: string }[] = [
  { value: 'add', label: '增加 Add' },
  { value: 'subtract', label: '扣减 Subtract' },
  { value: 'override', label: '覆盖 Override' },
]

const currentRaw = computed(() => props.user.quota ?? 0)
const numericAmount = computed(() => Number.parseFloat(String(amount.value)) || 0)
const deltaRaw = computed(() => parseQuotaFromDisplay(Math.abs(numericAmount.value)))
const overrideRaw = computed(() => parseQuotaFromDisplay(numericAmount.value))

const previewRaw = computed(() => {
  switch (mode.value) {
    case 'add':
      return currentRaw.value + deltaRaw.value
    case 'subtract':
      return currentRaw.value - deltaRaw.value
    case 'override':
      return overrideRaw.value
  }
})

/** 当前额度 → 调整后额度。展示值统一走货币模块，不做二次汇率换算。 */
const previewText = computed(() => {
  const current = formatQuotaWithCurrency(currentRaw.value)
  const next = formatQuotaWithCurrency(previewRaw.value)
  if (mode.value === 'override') return `${current} → ${next}`
  const sign = mode.value === 'add' ? '+' : '-'
  const entered = formatLocalCurrencyAmount(numericAmount.value)
  return `${current} ${sign} ${entered} = ${next}`
})

const currencyLabel = computed(() => getCurrencyLabel())
const inputStep = computed(() => (currencyLabel.value === 'Tokens' ? 1 : 0.000001))
const inputPlaceholder = computed(() =>
  currencyLabel.value === 'Tokens' ? '请输入 Token 数量' : `请输入金额（${currencyLabel.value}）`
)

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      mode.value = 'add'
      amount.value = ''
    }
  }
)

function selectMode(next: QuotaMode) {
  mode.value = next
  amount.value = ''
}

function close() {
  emit('update:modelValue', false)
}

async function save() {
  if (String(amount.value).trim() === '') {
    toast.error('请输入额度数值')
    return
  }
  if (!Number.isFinite(numericAmount.value)) {
    toast.error('请输入有效的额度数值')
    return
  }
  if (mode.value !== 'override' && numericAmount.value <= 0) {
    toast.error('变动额度需大于 0')
    return
  }
  if (mode.value !== 'override' && deltaRaw.value <= 0) {
    toast.error('额度变动过小，请增大数值')
    return
  }

  saving.value = true
  try {
    await api.post('/api/user/manage', {
      id: props.user.id,
      action: 'add_quota',
      mode: mode.value,
      value: mode.value === 'override' ? overrideRaw.value : deltaRaw.value,
    })
    toast.success('额度已调整')
    emit('saved')
    close()
  } catch (error) {
    toastFromError(error, '额度调整失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog v-model="open" title="调整用户额度" size="sm" description="选择操作模式并输入金额，变动会立即生效。">
    <div class="space-y-4">
      <div class="rounded-lg border border-border bg-muted/30 p-3 text-xs">
        <p class="text-muted-foreground">{{ props.user.username }} 当前额度</p>
        <p class="mt-1 text-base font-semibold tabular-nums">
          {{ formatQuotaWithCurrency(currentRaw) }}
        </p>
        <div class="mt-2 border-t border-border pt-2">
          <p class="text-muted-foreground">调整后额度（预览）</p>
          <p class="mt-1 text-base font-semibold tabular-nums text-primary">
            {{ formatQuotaWithCurrency(previewRaw) }}
          </p>
          <p class="mt-1 text-[11px] text-muted-foreground">{{ previewText }}</p>
        </div>
      </div>

      <div class="space-y-1.5">
        <label class="text-xs font-medium">模式</label>
        <div class="flex gap-1">
          <AppButton
            v-for="option in modeOptions"
            :key="option.value"
            size="sm"
            :variant="mode === option.value ? 'primary' : 'outline'"
            @click="selectMode(option.value)"
          >
            {{ option.label }}
          </AppButton>
        </div>
      </div>

      <div class="space-y-1.5">
        <label class="text-xs font-medium">金额（{{ currencyLabel }}）</label>
        <AppInput
          v-model="amount"
          type="number"
          :step="inputStep"
          :min="mode === 'override' ? undefined : 0"
          :placeholder="inputPlaceholder"
          @keydown.enter="save"
        />
        <p class="text-[11px] text-muted-foreground">
          {{ mode === 'override' ? '将可用额度直接设置为该金额' : '按该金额增加或扣减可用额度' }}
        </p>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" @click="save">确认调整</AppButton>
    </template>
  </AppDialog>
</template>
