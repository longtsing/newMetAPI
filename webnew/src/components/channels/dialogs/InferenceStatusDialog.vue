<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { getInferenceStatus } from '../channelApi'
import { CHANNEL_TYPE_SGLANG } from '../channelTypes'
import type { InferenceStatus } from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'sync-models'): void
  (event: 'test'): void
}>()

const provider = computed<'vllm' | 'sglang'>(() =>
  props.channel?.type === CHANNEL_TYPE_SGLANG ? 'sglang' : 'vllm'
)

const loading = ref(false)
const snapshot = ref<InferenceStatus | null>(null)
const autoRefresh = ref(false)
let timer: number | undefined

const metrics = computed<Array<{ name: string; labels: Record<string, string>; value: number }>>(
  () => (Array.isArray(snapshot.value?.metrics) ? snapshot.value!.metrics : [])
)
const endpoints = computed<Record<string, { status: number; error?: string }>>(
  () => (snapshot.value?.endpoints && typeof snapshot.value.endpoints === 'object' ? snapshot.value.endpoints : {}) as Record<string, { status: number; error?: string }>
)
const models = computed<Array<{ id: string; root: string; max_model_len: number | null }>>(
  () => (Array.isArray(snapshot.value?.models) ? snapshot.value!.models : [])
)

const displayMetrics = computed(() => metrics.value.slice(0, 60))

function stopTimer() {
  if (timer !== undefined) {
    window.clearInterval(timer)
    timer = undefined
  }
}

function restartTimer() {
  stopTimer()
  if (autoRefresh.value && props.modelValue) {
    timer = window.setInterval(() => void load(true), 5000)
  }
}

watch(autoRefresh, restartTimer)

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) {
      stopTimer()
      return
    }
    snapshot.value = null
    void load()
  }
)

onBeforeUnmount(stopTimer)

function close() {
  emit('update:modelValue', false)
}

async function load(silent = false) {
  if (!props.channel) return
  if (!silent) loading.value = true
  try {
    const res = await getInferenceStatus(props.channel.id, provider.value)
    snapshot.value = (res.data ?? null) as InferenceStatus | null
  } catch (error) {
    if (!silent) toastFromError(error, '获取推理状态失败')
  } finally {
    if (!silent) loading.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`${provider === 'vllm' ? 'vLLM' : 'SGLang'} 状态 · ${channel?.name || ''}`"
    description="查看推理服务的版本、端点健康度、已加载模型与运行指标。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <label class="flex cursor-pointer items-center gap-2 text-xs">
          <AppSwitch v-model="autoRefresh" /> 每 5 秒自动刷新
        </label>
        <div class="flex gap-1">
          <AppButton size="sm" variant="outline" :loading="loading" @click="load()">刷新</AppButton>
          <AppButton size="sm" variant="outline" @click="emit('sync-models')">同步模型</AppButton>
          <AppButton size="sm" variant="outline" @click="emit('test')">测试渠道</AppButton>
        </div>
      </div>

      <div v-if="loading && !snapshot" class="py-10 text-center text-sm text-muted-foreground">加载中…</div>
      <template v-else-if="snapshot">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <AppBadge variant="info">版本 {{ snapshot.version || '-' }}</AppBadge>
          <AppBadge v-for="(info, path) in endpoints" :key="path" :variant="info.status === 200 ? 'success' : 'danger'">
            {{ path }} {{ info.status }}<template v-if="info.error"> · {{ info.error }}</template>
          </AppBadge>
        </div>

        <div class="space-y-1.5">
          <p class="text-xs font-semibold">已加载模型</p>
          <div class="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            <p v-for="model in models" :key="model.id" class="font-mono text-[11px]">
              {{ model.id }} · root={{ model.root || '-' }} · max={{ model.max_model_len ?? '-' }}
            </p>
            <p v-if="!models.length" class="text-xs text-muted-foreground">暂无模型</p>
          </div>
        </div>

        <div class="space-y-1.5">
          <p class="text-xs font-semibold">运行指标</p>
          <div class="max-h-[40vh] overflow-y-auto rounded-lg border border-border">
            <div v-for="(metric, i) in displayMetrics" :key="`${metric.name}-${i}`" class="flex items-center justify-between border-b border-border px-3 py-1.5 text-[11px] last:border-0">
              <span class="font-mono">{{ metric.name }}<template v-for="(v, k) in metric.labels" :key="k"> {{ k }}={{ v }}</template></span>
              <span class="tabular-nums font-medium">{{ metric.value }}</span>
            </div>
            <p v-if="!displayMetrics.length" class="p-3 text-center text-xs text-muted-foreground">暂无指标</p>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">关闭</AppButton>
    </template>
  </AppDialog>
</template>
