<script setup lang="ts">
import { ref, watch } from 'vue'

import { batchSetChannelTag } from '../channelApi'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  ids: number[]
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const tag = ref('')
const saving = ref(false)

watch(
  () => props.modelValue,
  (open) => {
    if (open) tag.value = ''
  }
)

function close() {
  emit('update:modelValue', false)
}

async function save() {
  saving.value = true
  try {
    await batchSetChannelTag(props.ids, tag.value.trim() || null)
    toast.success('标签已设置')
    emit('saved')
    close()
  } catch (error) {
    toastFromError(error, '设置标签失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    title="批量设置标签"
    :description="`为选中的 ${ids.length} 个渠道设置标签。`"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="py-2">
      <label class="text-xs font-medium">标签名（留空则清除标签）</label>
      <AppInput v-model="tag" placeholder="例如：vip" class="mt-1.5" />
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" @click="save">确定</AppButton>
    </template>
  </AppDialog>
</template>
