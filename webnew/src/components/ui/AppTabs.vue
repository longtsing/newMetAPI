<script setup lang="ts">
import { cn } from '@/lib/utils'

interface TabItem {
  key: string
  label: string
  count?: number
}

defineProps({
  modelValue: { type: String, required: true },
  items: { type: Array as () => TabItem[], required: true },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: string): void }>()
</script>

<template>
  <div class="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1">
    <button
      v-for="item in items"
      :key="item.key"
      :class="
        cn(
          'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
          modelValue === item.key
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        )
      "
      @click="emits('update:modelValue', item.key)"
    >
      {{ item.label }}
      <span v-if="item.count !== undefined" class="text-[10px] opacity-70">{{ item.count }}</span>
    </button>
  </div>
</template>
