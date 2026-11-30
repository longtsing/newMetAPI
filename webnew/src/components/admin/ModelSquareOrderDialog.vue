<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RefreshCw } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const days = ref(7)
const mode = ref('manual')
const names = ref('')
const usage = ref('')
const loading = ref(false)
const saving = ref(false)

const modeOptions = [
  { label: '手动排序', value: 'manual' },
  { label: '按用量排序', value: 'usage' },
  { label: '混合排序', value: 'mixed' },
]

function parseOptionValue(options: { key?: string; value?: unknown }[], key: string): unknown {
  const found = options.find((option) => option.key === key)
  return found?.value
}

function parseNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return value.split('\n').map((item) => item.trim()).filter(Boolean)
  }
}

async function load() {
  loading.value = true
  try {
    const [optionsRes, usageRes] = await Promise.all([
      api.get<{ success?: boolean; data?: { key?: string; value?: unknown }[] }>('/api/option/'),
      api.get<{ success?: boolean; data?: string[] | Record<string, number> }>('/api/models/square_usage', { days: days.value }),
    ])
    const options = optionsRes.data ?? []
    mode.value = String(parseOptionValue(options, 'model_square_setting.sort_mode') ?? 'manual')
    days.value = Number(parseOptionValue(options, 'model_square_setting.sort_days') ?? days.value)
    names.value = parseNames(parseOptionValue(options, 'model_square_setting.sort_models')).join('\n')

    const raw = usageRes.data
    const usageNames = Array.isArray(raw)
      ? raw
      : Object.entries(raw ?? {})
          .sort((a, b) => Number(b[1]) - Number(a[1]))
          .map(([name]) => name)
    usage.value = usageNames.join('\n')
  } catch (error) {
    toastFromError(error, '加载广场排序配置失败')
  } finally {
    loading.value = false
  }
}

function useUsageOrder() {
  names.value = usage.value
  mode.value = 'usage'
}

async function save() {
  saving.value = true
  try {
    const list = names.value.split('\n').map((item) => item.trim()).filter(Boolean)
    await Promise.all([
      api.put('/api/option/', { key: 'model_square_setting.sort_mode', value: mode.value }),
      api.put('/api/option/', { key: 'model_square_setting.sort_days', value: days.value }),
      api.put('/api/option/', { key: 'model_square_setting.sort_models', value: JSON.stringify(list) }),
    ])
    toast.success('模型广场排序已保存')
    open.value = false
  } catch (error) {
    toastFromError(error, '保存广场排序失败')
  } finally {
    saving.value = false
  }
}

watch(() => props.modelValue, (value) => {
  if (value) void load()
})
</script>

<template>
  <AppDialog v-model="open" title="模型广场排序" size="lg" description="设置推荐模型的展示顺序，可按用量自动生成。">
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="mode" class="w-36 rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option v-for="option in modeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <select v-model.number="days" class="w-28 rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option :value="1">近 1 天</option>
          <option :value="7">近 7 天</option>
          <option :value="30">近 30 天</option>
        </select>
        <AppButton size="sm" variant="outline" :loading="loading" @click="load"><RefreshCw class="size-3.5" /> 刷新</AppButton>
        <AppButton size="sm" variant="outline" @click="useUsageOrder">使用用量排序</AppButton>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">展示顺序（每行一个模型）</span>
          <textarea v-model="names" rows="14" class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">用量参考</span>
          <textarea v-model="usage" rows="14" readonly class="w-full rounded-lg border border-border bg-muted/30 px-3 py-2 font-mono text-xs text-muted-foreground" />
        </label>
      </div>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton :loading="saving" @click="save">保存</AppButton>
    </template>
  </AppDialog>
</template>
