<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { fetchUpstreamModels, updateChannel } from '../channelApi'
import { parseModelsList } from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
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
const saving = ref(false)
const fetched = ref<string[]>([])
const selected = ref<string[]>([])
const filter = ref('')

const visibleModels = computed(() =>
  fetched.value.filter((m) => m.toLowerCase().includes(filter.value.trim().toLowerCase()))
)

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) return
    fetched.value = []
    filter.value = ''
    selected.value = parseModelsList(props.channel.models)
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
    fetched.value = [...new Set(list.map((m) => String(m || '').trim()).filter(Boolean))]
    // 保留上游返回的、当前渠道已有的模型
    const known = new Set(fetched.value)
    selected.value = [...new Set([...selected.value.filter((m) => known.has(m)), ...fetched.value])]
    toast.success(`已拉取 ${fetched.value.length} 个模型`)
  } catch (error) {
    fetched.value = []
    toastFromError(error, '拉取模型失败')
  } finally {
    loading.value = false
  }
}

function toggle(model: string) {
  const i = selected.value.indexOf(model)
  if (i >= 0) selected.value.splice(i, 1)
  else selected.value.push(model)
}

function toggleAll() {
  if (selected.value.length === fetched.value.length) selected.value = []
  else selected.value = [...fetched.value]
}

async function save() {
  if (!props.channel) return
  saving.value = true
  try {
    await updateChannel(props.channel.id, { models: selected.value.join(',') })
    toast.success('模型列表已更新')
    emit('saved')
    close()
  } catch (error) {
    toastFromError(error, '保存模型失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`拉取模型 · ${channel?.name || ''}`"
    description="从上游拉取可用模型，勾选后保存到该渠道。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div class="flex items-center gap-2">
        <AppInput v-model="filter" size="sm" placeholder="筛选模型" class="flex-1" />
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">重新拉取</AppButton>
        <AppButton size="sm" variant="ghost" @click="toggleAll">
          {{ selected.length === fetched.length ? '取消全选' : '全选' }}
        </AppButton>
      </div>

      <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">拉取中…</div>
      <div v-else-if="!fetched.length" class="py-10 text-center text-sm text-muted-foreground">
        上游未返回模型，请检查渠道配置。
      </div>
      <div v-else class="max-h-[50vh] space-y-1 overflow-y-auto rounded-lg border border-border p-2">
        <label
          v-for="model in visibleModels"
          :key="model"
          class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent"
        >
          <input
            type="checkbox"
            class="size-3.5 accent-primary"
            :checked="selected.includes(model)"
            @change="toggle(model)"
          />
          <span class="font-mono">{{ model }}</span>
        </label>
        <p v-if="!visibleModels.length" class="py-4 text-center text-[11px] text-muted-foreground">没有匹配的模型</p>
      </div>
      <p class="text-[11px] text-muted-foreground">已选择 {{ selected.length }} / {{ fetched.length }} 个模型</p>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" :disabled="!fetched.length" @click="save">保存模型</AppButton>
    </template>
  </AppDialog>
</template>
