<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Play } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { api, ApiError } from '@/lib/api'
import { toastFromError } from '@/lib/toast'
import {
  DRY_RUN_FORMATS,
  dryRunExample,
  dryRunPath,
} from './request-plugin-schema'
import type { RequestPluginInstance, RequestPluginDryRunResult } from './types'

const props = withDefaults(defineProps<{
  instance: RequestPluginInstance | null
  groups?: string[]
  disabled?: boolean
}>(), {
  groups: () => [],
  disabled: false,
})

const format = ref('openai')
const group = ref('')
const body = ref('')
const reply = ref('')
const running = ref(false)
const result = ref<RequestPluginDryRunResult | null>(null)
const error = ref('')

const formatOptions = DRY_RUN_FORMATS.map((item) => ({ label: item.label, value: item.value }))

function exampleBody() {
  const model = DRY_RUN_FORMATS.find((item) => item.value === format.value)?.model ?? 'gpt-4.1-mini'
  body.value = JSON.stringify(dryRunExample(format.value, model), null, 2)
  result.value = null
  error.value = ''
}

watch(format, () => {
  exampleBody()
}, { immediate: true })

// 配置变更后旧结果不再对应当前实例，清空以免误读。
watch(
  () => JSON.stringify(props.instance ?? null),
  (next, previous) => {
    if (previous !== undefined && next !== previous) {
      result.value = null
      error.value = ''
    }
  }
)

const canRun = computed(() => Boolean(props.instance) && !props.disabled && !running.value)

async function run() {
  if (!props.instance) return
  let parsed: unknown
  try {
    parsed = JSON.parse(body.value)
  } catch {
    error.value = '请求体不是合法的 JSON'
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    error.value = '请求体必须是 JSON 对象'
    return
  }
  const requestBody = parsed as { model?: unknown }
  const model = typeof requestBody.model === 'string' && requestBody.model.trim()
    ? requestBody.model
    : (DRY_RUN_FORMATS.find((item) => item.value === format.value)?.model ?? 'gpt-4.1-mini')
  running.value = true
  error.value = ''
  result.value = null
  try {
    const res = await api.post<{ success?: boolean; message?: string; data?: RequestPluginDryRunResult }>(
      '/api/request_plugin/dry_run',
      {
        format: format.value,
        path: dryRunPath(format.value, model),
        model,
        group: group.value || undefined,
        body: parsed,
        instance: props.instance,
        reply: reply.value.trim() || undefined,
      }
    )
    result.value = res.data ?? null
  } catch (err) {
    if (err instanceof ApiError) error.value = err.message
    else toastFromError(err, '试运行失败')
  } finally {
    running.value = false
  }
}

const resultJson = computed(() => JSON.stringify(result.value, null, 2))
</script>

<template>
  <div class="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
    <div class="flex items-center justify-between gap-2">
      <p class="text-xs font-semibold">即时试运行</p>
      <AppButton v-if="!disabled" size="sm" variant="ghost" @click="exampleBody">载入示例</AppButton>
    </div>

    <p v-if="!instance" class="text-[11px] text-muted-foreground">请先完成配置，才能使用当前实例试运行。</p>

    <div class="grid grid-cols-2 gap-2">
      <AppSelect v-model="format" :options="formatOptions" size="sm" :disabled="disabled" />
      <AppInput v-model="group" placeholder="分组（可选）" size="sm" :disabled="disabled" />
    </div>

    <label class="block">
      <span class="mb-1 block text-[11px] font-medium">请求体（JSON）</span>
      <textarea
        v-model="body"
        rows="7"
        :disabled="disabled"
        class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px] outline-none focus:ring-2 focus:ring-ring/30"
      />
    </label>
    <label class="block">
      <span class="mb-1 block text-[11px] font-medium">模型回复（可选，用于回复检查钩子）</span>
      <textarea
        v-model="reply"
        rows="2"
        :disabled="disabled"
        class="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-ring/30"
        placeholder="留空则跳过回复检查"
      />
    </label>

    <p v-if="error" class="text-[11px] text-destructive">{{ error }}</p>

    <AppButton size="sm" :disabled="!canRun" :loading="running" @click="run">
      <Play class="size-3.5" /> 运行
    </AppButton>

    <div v-if="result" class="space-y-2 border-t border-border pt-2">
      <p v-if="result.rejected" class="rounded-lg bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
        已拒绝（{{ result.rejected.code }}）：{{ result.rejected.message }}
      </p>
      <p v-if="result.failed" class="rounded-lg bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
        失败（{{ result.failed.instance }}）：{{ result.failed.error }}
      </p>
      <div v-if="result.steps?.length" class="space-y-1">
        <p class="text-[11px] font-medium">执行步骤</p>
        <div v-for="(step, index) in result.steps" :key="index" class="rounded-md border border-border px-2 py-1.5 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate font-medium">{{ step.name || step.instance }}</span>
            <span class="shrink-0 text-muted-foreground">{{ step.stage }} · {{ step.duration_ms }}ms</span>
          </div>
          <p class="mt-0.5 text-muted-foreground">{{ step.action }} · 影响 {{ step.effects }} 处</p>
          <p v-if="step.error" class="text-destructive">{{ step.error }}</p>
        </div>
      </div>
      <div>
        <p class="mb-1 text-[11px] font-medium">处理后请求体</p>
        <pre class="max-h-64 overflow-auto rounded-lg bg-background p-2 font-mono text-[10px] leading-relaxed">{{ resultJson }}</pre>
      </div>
    </div>
  </div>
</template>
