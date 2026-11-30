<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Eye, WandSparkles } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { api } from '@/lib/api'
import {
  PRICING_FIELD_LABELS,
  formatPricingValue,
  getPricingValue,
  type PriceChangeView,
} from '@/lib/model-pricing'
import { toastFromError } from '@/lib/toast'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  changes: { type: Array as () => PriceChangeView[], default: () => [] },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'confirm'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const selectedModel = ref('')
const previewText = ref('')
const conversionText = ref('')
const busy = ref(false)

const options = computed(() =>
  props.changes.map((change) => ({ label: change.model_name, value: change.model_name }))
)
const current = computed(() => props.changes.find((item) => item.model_name === selectedModel.value))

const changedFields = computed(() => {
  if (!current.value) return [] as { key: string; before: string; after: string }[]
  const keys = new Set([
    ...Object.keys(current.value.before),
    ...Object.keys(current.value.after),
  ])
  return [...keys]
    .filter(
      (key) =>
        JSON.stringify(getPricingValue(current.value!.before, key)) !==
        JSON.stringify(getPricingValue(current.value!.after, key))
    )
    .sort()
    .map((key) => ({
      key,
      before: formatPricingValue(key, getPricingValue(current.value!.before, key)),
      after: formatPricingValue(key, getPricingValue(current.value!.after, key)),
    }))
})

function labelOf(key: string) {
  return PRICING_FIELD_LABELS[key as keyof typeof PRICING_FIELD_LABELS] ?? key
}

watch(
  () => props.modelValue,
  (value) => {
    if (!value) return
    previewText.value = ''
    conversionText.value = ''
    selectedModel.value = props.changes[0]?.model_name ?? ''
  }
)

watch(selectedModel, () => {
  previewText.value = ''
  conversionText.value = ''
})

async function call(endpoint: 'preview' | 'convert') {
  if (!current.value) return
  busy.value = true
  try {
    const res = await api.post<{ success?: boolean; data?: Record<string, unknown> }>(
      `/api/option/model_pricing/${endpoint}`,
      { model_name: current.value.model_name, pricing: current.value.after }
    )
    const text = JSON.stringify(res.data ?? {}, null, 2)
    if (endpoint === 'preview') previewText.value = text
    else conversionText.value = text
  } catch (error) {
    toastFromError(error, endpoint === 'preview' ? '预览定价失败' : '转换检查失败')
  } finally {
    busy.value = false
  }
}

function confirm() {
  emit('confirm')
  open.value = false
}
</script>

<template>
  <AppDialog
    v-model="open"
    title="价格变更确认"
    description="请核对变更内容，确认后将保存到服务端。"
    size="lg"
  >
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-xs text-muted-foreground">变更模型 {{ changes.length }} 个</span>
        <div class="w-64">
          <AppSelect v-model="selectedModel" size="sm" :options="options" />
        </div>
        <AppButton size="sm" variant="outline" :loading="busy" :disabled="!current" @click="call('preview')">
          <Eye class="size-3.5" /> 预览生效价格
        </AppButton>
        <AppButton size="sm" variant="outline" :loading="busy" :disabled="!current" @click="call('convert')">
          <WandSparkles class="size-3.5" /> 表达式转换检查
        </AppButton>
      </div>

      <div v-if="current" class="rounded-lg border border-border">
        <div class="border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium">
          {{ current.model_name }}
        </div>
        <div v-if="changedFields.length" class="divide-y divide-border/70">
          <div
            v-for="field in changedFields"
            :key="field.key"
            class="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-2 text-xs"
          >
            <span class="text-muted-foreground">{{ labelOf(field.key) }}</span>
            <span class="font-mono text-muted-foreground">{{ field.before }}</span>
            <span class="font-mono font-medium">→ {{ field.after }}</span>
          </div>
        </div>
        <div v-else class="px-3 py-4 text-center text-xs text-muted-foreground">该模型没有可展示的字段差异。</div>
      </div>

      <div v-if="previewText" class="space-y-1">
        <p class="text-xs font-medium">生效价格预览（/preview）</p>
        <pre class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-2 text-[11px]">{{ previewText }}</pre>
      </div>
      <div v-if="conversionText" class="space-y-1">
        <p class="text-xs font-medium">转换结果（/convert）</p>
        <pre class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-2 text-[11px]">{{ conversionText }}</pre>
      </div>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton :loading="saving" :disabled="!changes.length" @click="confirm">确认保存</AppButton>
    </template>
  </AppDialog>
</template>
