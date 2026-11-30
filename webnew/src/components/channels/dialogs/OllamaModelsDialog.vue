<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { deleteOllamaModel, fetchUpstreamModels, updateChannel } from '../channelApi'
import { parseModelsList } from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { getAccessToken } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const loading = ref(false)
const models = ref<string[]>([])
const selected = ref<string[]>([])
const search = ref('')
const pullName = ref('')
const pulling = ref(false)
const progress = ref('')
const deleting = ref('')

const filtered = computed(() =>
  models.value.filter((m) => m.toLowerCase().includes(search.value.trim().toLowerCase()))
)

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) return
    search.value = ''
    pullName.value = ''
    progress.value = ''
    void load()
  }
)

function close() {
  emit('update:modelValue', false)
}

async function load() {
  if (!props.channel) return
  loading.value = true
  try {
    const res = await fetchUpstreamModels(props.channel.id)
    const list = Array.isArray(res.data) ? res.data : []
    models.value = [...new Set(list.map((m) => String(m || '').trim()).filter(Boolean))]
    selected.value = [...models.value]
  } catch (error) {
    models.value = []
    toastFromError(error, '加载 Ollama 模型失败')
  } finally {
    loading.value = false
  }
}

function toggle(model: string) {
  const i = selected.value.indexOf(model)
  if (i >= 0) selected.value.splice(i, 1)
  else selected.value.push(model)
}

async function applySelection(mode: 'append' | 'replace') {
  if (!props.channel) return
  if (!selected.value.length) {
    toast.info('未选择模型')
    return
  }
  const next = mode === 'replace'
    ? [...new Set(selected.value)]
    : [...new Set([...parseModelsList(props.channel.models), ...selected.value])]
  try {
    await updateChannel(props.channel.id, { models: next.join(',') })
    toast.success(mode === 'replace' ? '模型列表已更新' : '模型已追加')
    emit('saved')
  } catch (error) {
    toastFromError(error, '保存模型失败')
  }
}

async function remove(model: string) {
  if (!props.channel) return
  deleting.value = model
  try {
    await deleteOllamaModel(props.channel.id, model)
    toast.success(`已删除模型 ${model}`)
    await load()
    emit('saved')
  } catch (error) {
    toastFromError(error, '删除模型失败')
  } finally {
    deleting.value = ''
  }
}

/** 通过 SSE 流式拉取模型到 Ollama 服务。 */
async function pull() {
  if (!props.channel) return
  const name = pullName.value.trim()
  if (!name) {
    toast.error('请输入模型名称')
    return
  }
  pulling.value = true
  progress.value = '开始拉取…'
  try {
    const token = getAccessToken()
    const response = await fetch('/api/channel/ollama/pull/stream', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ channel_id: props.channel.id, model_name: name }),
    })
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const data = line.slice(6)
        if (!data || data === '[DONE]') continue
        try {
          const parsed = JSON.parse(data)
          progress.value = String(parsed.status || parsed.message || JSON.stringify(parsed))
        } catch {
          progress.value = data
        }
      }
    }
    toast.success('模型拉取完成')
    await load()
    emit('saved')
  } catch (error) {
    toastFromError(error, '拉取模型失败')
  } finally {
    pulling.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`Ollama 模型管理 · ${channel?.name || ''}`"
    description="查看上游 Ollama 已安装模型，可拉取新模型、删除模型，或应用模型到渠道。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div class="flex items-end gap-2 rounded-lg border border-border p-3">
        <div class="flex-1 space-y-1.5">
          <label class="text-xs font-medium">拉取新模型</label>
          <AppInput v-model="pullName" size="sm" placeholder="例如 llama3:8b" />
        </div>
        <AppButton size="sm" :loading="pulling" @click="pull">拉取</AppButton>
      </div>
      <p v-if="progress" class="text-[11px] text-muted-foreground">进度：{{ progress }}</p>

      <div class="flex items-center gap-2">
        <AppInput v-model="search" size="sm" placeholder="筛选模型" class="flex-1" />
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">刷新</AppButton>
        <AppButton size="sm" variant="outline" @click="applySelection('append')">追加到渠道</AppButton>
        <AppButton size="sm" variant="outline" @click="applySelection('replace')">替换渠道模型</AppButton>
      </div>

      <div v-if="loading" class="py-8 text-center text-sm text-muted-foreground">加载中…</div>
      <div v-else-if="!models.length" class="py-8 text-center text-sm text-muted-foreground">暂无模型</div>
      <div v-else class="max-h-[45vh] space-y-1 overflow-y-auto rounded-lg border border-border p-2">
        <div v-for="model in filtered" :key="model" class="flex items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
          <input type="checkbox" class="size-3.5 accent-primary" :checked="selected.includes(model)" @change="toggle(model)" />
          <span class="min-w-0 flex-1 truncate font-mono">{{ model }}</span>
          <AppButton size="sm" variant="ghost" class="text-destructive" :loading="deleting === model" @click="remove(model)">删除</AppButton>
        </div>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">关闭</AppButton>
    </template>
  </AppDialog>
</template>
