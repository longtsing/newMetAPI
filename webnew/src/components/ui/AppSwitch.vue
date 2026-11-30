<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps({
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :disabled="disabled"
    :class="
      cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50',
        modelValue ? 'bg-primary' : 'bg-muted-foreground/30'
      )
    "
    @click="emits('update:modelValue', !modelValue)"
  >
    <span
      :class="
        cn(
          'absolute size-4 rounded-full bg-white shadow-sm transition-transform',
          modelValue ? 'translate-x-[18px]' : 'translate-x-0.5'
        )
      "
    />
  </button>
</template>
