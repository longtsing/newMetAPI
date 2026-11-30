<script setup lang="ts">
import { computed, useAttrs } from 'vue'

import { cn } from '@/lib/utils'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  placeholder: { type: String, default: '' },
  type: { type: String, default: 'text' },
  disabled: { type: Boolean, default: false },
  invalid: { type: Boolean, default: false },
  size: { type: String, default: 'md' },
})

const emits = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'keydown.enter', value: KeyboardEvent): void
}>()

const attrs = useAttrs()

const classes = computed(() =>
  cn(
    'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs transition-[color,box-shadow]',
    'placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 outline-none',
    'disabled:cursor-not-allowed disabled:opacity-50',
    props.invalid && 'border-destructive focus-visible:ring-destructive/30',
    props.size === 'lg' && 'h-10',
    attrs.class as string
  )
)
</script>

<template>
  <input
    v-bind="attrs"
    :type="type"
    :class="classes"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    @input="emits('update:modelValue', ($event.target as HTMLInputElement).value)"
    @keydown.enter="emits('keydown.enter', $event as KeyboardEvent)"
  />
</template>
