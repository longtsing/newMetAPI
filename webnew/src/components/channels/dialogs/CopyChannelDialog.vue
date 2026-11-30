<script setup lang="ts">
import { ref, watch } from 'vue'

import { copyChannel } from '../channelApi'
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
  (event: 'copied'): void
}>()

const suffix = ref('_copy')
const resetBalance = ref(true)
const loading = ref(false)

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open) return
    suffix.value = '_copy'
    resetBalance.value = true
  }
)

function close() {
  emit('update:modelValue', false)
}

async function confirm() {
  if (!props.channel) return
  loading.value = true
  try {
    await copyChannel(props.channel.id, suffix.value, resetBalance.value)
    toast.success('渠道已复制')
    emit('copied')
    close()
  } catch (error) {
    toastFromError(error, '复制渠道失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`复制渠道 · ${channel?.name || ''}`"
    description="创建一个新渠道副本，可指定名称后缀并重置余额与已用额度。"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4 py-2">
      <div class="space-y-1.5">
        <label class="text-xs font-medium">名称后缀</label>
        <AppInput v-model="suffix" placeholder="_copy" />
        <p class="text-[11px] text-muted-foreground">新名称：{{ channel?.name }}{{ suffix }}</p>
      </div>
      <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
        <span>重置余额与已用额度</span>
        <input v-model="resetBalance" type="checkbox" class="size-3.5 accent-primary" />
      </label>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="loading" @click="confirm">复制渠道</AppButton>
    </template>
  </AppDialog>
</template>
