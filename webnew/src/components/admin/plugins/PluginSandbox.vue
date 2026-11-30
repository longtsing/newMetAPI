<script setup lang="ts">
import { ref } from 'vue'
import { Play } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { api, type ApiResponse } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  pluginKey: string
  hooks?: string[] | null
}>()

const hooks = [
  'resolveRequest',
  'buildSubmitRequest',
  'parseSubmitResponse',
  'extractUsage',
  'parseTaskResult',
  'renderers.openai_video',
]

const hook = ref(props.hooks?.[0] ?? 'resolveRequest')
const args = ref('[]')
const result = ref('')
const running = ref(false)
const errorText = ref('')

async function run() {
  let parsed: unknown[]
  try {
    const value = JSON.parse(args.value || '[]')
    if (!Array.isArray(value)) throw new Error('参数必须是 JSON 数组')
    parsed = value
  } catch {
    errorText.value = '参数不是合法的 JSON 数组'
    return
  }
  const dot = hook.value.indexOf('.')
  const payload = {
    hook: dot >= 0 ? hook.value.slice(0, dot) : hook.value,
    member: dot >= 0 ? hook.value.slice(dot + 1) : undefined,
    args: parsed,
  }
  running.value = true
  result.value = ''
  errorText.value = ''
  try {
    const res = await api.post<ApiResponse<unknown>>(
      `/api/plugin/task/${encodeURIComponent(props.pluginKey)}/dryrun`,
      payload
    )
    result.value = JSON.stringify(res.data ?? res, null, 2)
    toast.success('沙箱试运行完成')
  } catch (error) {
    toastFromError(error, '沙箱试运行失败')
  } finally {
    running.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="grid gap-4 sm:grid-cols-2">
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">Hook</span>
        <select v-model="hook" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option v-for="item in hooks" :key="item" :value="item">{{ item }}</option>
        </select>
        <span class="mt-1 block text-[11px] text-muted-foreground">带点的名称会拆分为 hook 与 member</span>
      </label>
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">参数（JSON 数组）</span>
        <input v-model="args" class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs" />
      </label>
    </div>
    <p v-if="errorText" class="text-xs text-destructive">{{ errorText }}</p>
    <div v-if="result">
      <p class="mb-1.5 text-xs font-medium">运行结果</p>
      <pre class="max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]">{{ result }}</pre>
    </div>
    <AppButton :loading="running" @click="run">
      <Play class="size-3.5" /> 运行
    </AppButton>
  </div>
</template>
