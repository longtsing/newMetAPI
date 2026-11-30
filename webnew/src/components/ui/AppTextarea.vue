<script setup lang="ts">
import { computed } from 'vue'

import { cn } from '@/lib/utils'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  placeholder: { type: String, default: '' },
  rows: { type: Number, default: 3 },
  disabled: { type: Boolean, default: false },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: string): void }>()

const classes = computed(() =>
  cn(
    'w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs',
    'placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 outline-none',
    props.disabled && 'cursor-not-allowed opacity-50'
  )
)
</script>

<template>
  <textarea
    :class="classes"
    :rows="rows"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    @input="emits('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
  />
</template>
