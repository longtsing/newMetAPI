<script setup lang="ts">
import { ref, watch } from 'vue'

import { editTagChannels, getTagModels } from '../channelApi'
import { parseGroupsList } from '../channelTypes'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  tag: string
  groupOptions: string[]
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const loading = ref(false)
const saving = ref(false)
const newTag = ref('')
const models = ref('')
const modelMapping = ref('')
const groups = ref<string[]>([])

watch(
  () => [props.modelValue, props.tag] as const,
  ([open]) => {
    if (!open) return
    newTag.value = props.tag
    models.value = ''
    modelMapping.value = ''
    groups.value = []
    void load()
  }
)

function close() {
  emit('update:modelValue', false)
}

async function load() {
  if (!props.tag) return
  loading.value = true
  try {
    const res = await getTagModels(props.tag)
    models.value = typeof res.data === 'string' ? res.data : ''
  } catch (error) {
    toastFromError(error, '加载标签数据失败')
  } finally {
    loading.value = false
  }
}

function toggleGroup(group: string) {
  const i = groups.value.indexOf(group)
  if (i >= 0) groups.value.splice(i, 1)
  else groups.value.push(group)
}

async function save() {
  if (!props.tag) return
  if (modelMapping.value.trim()) {
    try {
      JSON.parse(modelMapping.value)
    } catch {
      toast.error('模型映射必须是合法 JSON')
      return
    }
  }
  const params: Record<string, unknown> = { tag: props.tag }
  if (newTag.value !== props.tag) params.new_tag = newTag.value || undefined
  if (models.value.trim()) params.models = models.value
  if (modelMapping.value.trim()) params.model_mapping = modelMapping.value
  if (groups.value.length) params.groups = groups.value.join(',')
  if (Object.keys(params).length === 1) {
    toast.warning('没有要保存的更改')
    return
  }
  saving.value = true
  try {
    await editTagChannels(params)
    toast.success('标签已更新')
    emit('saved')
    close()
  } catch (error) {
    toastFromError(error, '更新标签失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`批量编辑标签 · ${tag}`"
    description="此操作会作用于所有使用该标签的渠道，请谨慎修改。"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div v-if="loading" class="py-8 text-center text-sm text-muted-foreground">加载中…</div>
      <template v-else>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">新标签名（留空保持）</label>
          <AppInput v-model="newTag" placeholder="留空则不修改" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">模型列表（逗号分隔）</label>
          <AppTextarea v-model="models" :rows="3" placeholder="gpt-4o, gpt-4o-mini" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">模型映射（JSON 对象）</label>
          <AppTextarea v-model="modelMapping" :rows="2" placeholder='{"public-model":"upstream-model"}' />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">用户分组</label>
          <div class="flex flex-wrap gap-2 rounded-lg border border-border p-2">
            <label v-for="group in (groupOptions.length ? groupOptions : ['default'])" :key="group" class="flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-2 py-1 text-[11px]">
              <input type="checkbox" class="size-3 accent-primary" :checked="groups.includes(group)" @change="toggleGroup(group)" />
              {{ group }}
            </label>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" @click="save">保存标签更改</AppButton>
    </template>
  </AppDialog>
</template>
