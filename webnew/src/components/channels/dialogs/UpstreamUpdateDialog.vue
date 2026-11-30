<script setup lang="ts">
import { ref, watch } from 'vue'

import {
  applyChannelUpdates,
  detectChannelUpdates,
  type UpstreamUpdateResponse,
} from '../channelApi'
import { parseModelsList } from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'applied'): void
}>()

const detecting = ref(false)
const applying = ref(false)
const addModels = ref<string[]>([])
const removeModels = ref<string[]>([])
const selectedAdd = ref<string[]>([])
const selectedRemove = ref<string[]>([])
const detected = ref(false)

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) return
    addModels.value = []
    removeModels.value = []
    selectedAdd.value = []
    selectedRemove.value = []
    detected.value = false
    void detect()
  }
)

function close() {
  emit('update:modelValue', false)
}

async function detect() {
  if (!props.channel) return
  detecting.value = true
  detected.value = false
  try {
    const res: UpstreamUpdateResponse<{ add_models: string[] | null; remove_models: string[] | null }> =
      await detectChannelUpdates(props.channel.id)
    addModels.value = parseModelsList((res.data?.add_models ?? []).join(','))
    removeModels.value = parseModelsList((res.data?.remove_models ?? []).join(','))
    selectedAdd.value = [...addModels.value]
    selectedRemove.value = [...removeModels.value]
    detected.value = true
    toast.success(`检测完成：新增 ${addModels.value.length} 个，移除 ${removeModels.value.length} 个`)
  } catch (error) {
    toastFromError(error, '检测上游更新失败')
  } finally {
    detecting.value = false
  }
}

function toggle(list: string[], model: string) {
  const i = list.indexOf(model)
  if (i >= 0) list.splice(i, 1)
  else list.push(model)
}

async function apply() {
  if (!props.channel) return
  if (!selectedAdd.value.length && !selectedRemove.value.length) {
    toast.info('没有选择要应用的模型变更')
    return
  }
  applying.value = true
  try {
    const res = await applyChannelUpdates(props.channel.id, selectedAdd.value, selectedRemove.value)
    const added = res.data?.added_models?.length ?? 0
    const removed = res.data?.removed_models?.length ?? 0
    toast.success(`已应用更新：新增 ${added} 个，移除 ${removed} 个`)
    emit('applied')
    close()
  } catch (error) {
    toastFromError(error, '应用上游更新失败')
  } finally {
    applying.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`上游模型更新 · ${channel?.name || ''}`"
    description="检测上游新增/移除的模型，勾选要应用的变更并同步到渠道。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <p class="text-xs text-muted-foreground">检测上游模型与当前渠道的差异。</p>
        <AppButton size="sm" variant="outline" :loading="detecting" @click="detect">重新检测</AppButton>
      </div>

      <div v-if="detecting" class="py-10 text-center text-sm text-muted-foreground">检测中…</div>
      <template v-else-if="detected">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-semibold text-success">上游新增（{{ addModels.length }}）</p>
            <AppButton size="sm" variant="ghost" @click="selectedAdd = selectedAdd.length === addModels.length ? [] : [...addModels]">
              {{ selectedAdd.length === addModels.length ? '取消全选' : '全选' }}
            </AppButton>
          </div>
          <div class="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            <label v-for="m in addModels" :key="m" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
              <input type="checkbox" class="size-3.5 accent-primary" :checked="selectedAdd.includes(m)" @change="toggle(selectedAdd, m)" />
              <span class="font-mono">{{ m }}</span>
            </label>
            <p v-if="!addModels.length" class="py-2 text-center text-[11px] text-muted-foreground">无新增模型</p>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-semibold text-destructive">上游移除（{{ removeModels.length }}）</p>
            <AppButton size="sm" variant="ghost" @click="selectedRemove = selectedRemove.length === removeModels.length ? [] : [...removeModels]">
              {{ selectedRemove.length === removeModels.length ? '取消全选' : '全选' }}
            </AppButton>
          </div>
          <div class="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            <label v-for="m in removeModels" :key="m" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
              <input type="checkbox" class="size-3.5 accent-primary" :checked="selectedRemove.includes(m)" @change="toggle(selectedRemove, m)" />
              <span class="font-mono">{{ m }}</span>
            </label>
            <p v-if="!removeModels.length" class="py-2 text-center text-[11px] text-muted-foreground">无移除模型</p>
          </div>
        </div>
      </template>
      <div v-else class="py-10 text-center text-sm text-muted-foreground">尚未检测</div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="applying" :disabled="!detected || (!selectedAdd.length && !selectedRemove.length)" @click="apply">
        应用更新
      </AppButton>
    </template>
  </AppDialog>
</template>
