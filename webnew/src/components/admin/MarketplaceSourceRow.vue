<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'

interface MarketplaceSource {
  name: string
  index_url: string
}

const props = defineProps<{
  source: MarketplaceSource
}>()

const emit = defineEmits<{
  (e: 'update', field: 'name' | 'index_url', value: string | number): void
  (e: 'remove'): void
}>()
</script>

<template>
  <div class="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
    <div class="min-w-[140px] flex-1 space-y-1.5">
      <label class="text-[11px] text-muted-foreground">名称</label>
      <AppInput
        :model-value="props.source.name"
        placeholder="例如：Official"
        @update:model-value="emit('update', 'name', $event)"
      />
    </div>
    <div class="min-w-[240px] flex-[2] space-y-1.5">
      <label class="text-[11px] text-muted-foreground">索引地址</label>
      <AppInput
        :model-value="props.source.index_url"
        placeholder="https://.../index.json"
        @update:model-value="emit('update', 'index_url', $event)"
      />
    </div>
    <AppButton variant="ghost" size="icon" title="移除" @click="emit('remove')">
      <Trash2 class="size-3.5 text-destructive" />
    </AppButton>
  </div>
</template>
