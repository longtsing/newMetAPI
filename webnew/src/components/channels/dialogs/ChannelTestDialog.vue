<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { testChannel, type ChannelTestResult } from '../channelApi'
import { parseModelsList } from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'tested', row: ChannelItem): void
}>()

const endpointOptions = [
  { label: '自动检测（默认）', value: 'auto' },
  { label: 'OpenAI (/v1/chat/completions)', value: 'openai' },
  { label: 'OpenAI Responses (/v1/responses)', value: 'openai-response' },
  { label: 'OpenAI Response Compaction', value: 'openai-response-compact' },
  { label: 'Anthropic (/v1/messages)', value: 'anthropic' },
  { label: 'Gemini (generateContent)', value: 'gemini' },
  { label: 'Jina Rerank (/v1/rerank)', value: 'jina-rerank' },
  { label: 'Image Generation (/v1/images/generations)', value: 'image-generation' },
  { label: 'Embeddings (/v1/embeddings)', value: 'embeddings' },
]

const streamIncompatible = new Set([
  'embeddings', 'image-generation', 'jina-rerank', 'openai-response-compact',
])

const model = ref('')
const endpoint = ref('auto')
const stream = ref(false)
const loading = ref(false)
const result = ref<ChannelTestResult | null>(null)

const modelOptions = computed(() => [
  { label: '默认', value: '' },
  ...parseModelsList(props.channel?.models).map((m) => ({ label: m, value: m })),
])

const streamDisabled = computed(() => streamIncompatible.has(endpoint.value))

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open) return
    model.value = ''
    endpoint.value = 'auto'
    stream.value = false
    result.value = null
  }
)

function close() {
  emit('update:modelValue', false)
}

function formatDuration(res: ChannelTestResult): string {
  const rt = res.data?.response_time
  if (typeof rt === 'number' && Number.isFinite(rt)) {
    return rt >= 1000 ? `${(rt / 1000).toFixed(2)} s` : `${Math.max(1, Math.round(rt))} ms`
  }
  if (typeof res.time === 'number' && res.time > 0) {
    return `${Math.max(1, Math.round(res.time * 1000))} ms`
  }
  return '-'
}

async function runTest() {
  if (!props.channel) return
  loading.value = true
  result.value = null
  try {
    const params: Record<string, string | boolean> = {}
    if (model.value.trim()) params.model = model.value.trim()
    if (endpoint.value !== 'auto') params.endpoint_type = endpoint.value
    if (stream.value && !streamDisabled.value) params.stream = true
    const res = await testChannel(props.channel.id, params)
    result.value = res
    if (res.success) {
      const duration = formatDuration(res)
      toast.success('渠道测试成功' + (duration !== '-' ? ` · 响应 ${duration}` : ''))
    } else {
      toast.error(res.message || '渠道测试失败' + (res.error_code ? ` (${res.error_code})` : ''))
    }
    emit('tested', props.channel)
  } catch (error) {
    toastFromError(error, '渠道测试失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`测试渠道${channel ? ` · ${channel.name}` : ''}`"
    description="可指定测试模型、端点与流式模式；留空则使用渠道默认配置。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label class="text-xs font-medium">测试模型</label>
          <AppSelect v-model="model" :options="modelOptions" placeholder="默认" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">端点类型</label>
          <AppSelect v-model="endpoint" :options="endpointOptions" />
        </div>
      </div>
      <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
        <span>流式模式测试</span>
        <AppSwitch v-model="stream" :disabled="streamDisabled" />
      </label>
      <p v-if="streamDisabled" class="text-[11px] text-muted-foreground">当前端点不支持流式测试。</p>

      <div class="flex justify-end">
        <AppButton :loading="loading" @click="runTest">开始测试</AppButton>
      </div>

      <div v-if="result" class="rounded-lg border border-border bg-muted/30 p-3">
        <div class="mb-2 flex items-center gap-2 text-xs font-medium">
          <span :class="result.success ? 'text-success' : 'text-destructive'">
            {{ result.success ? '测试成功' : '测试失败' }}
          </span>
          <span v-if="result.data?.response_time" class="text-muted-foreground">
            响应 {{ formatDuration(result) }}
          </span>
          <span v-if="result.error_code" class="text-muted-foreground">错误码 {{ result.error_code }}</span>
        </div>
        <pre class="max-h-[40vh] overflow-auto whitespace-pre-wrap break-all text-[11px]">{{ JSON.stringify(result, null, 2) }}</pre>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">关闭</AppButton>
    </template>
  </AppDialog>
</template>
