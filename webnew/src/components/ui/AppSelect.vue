<script setup lang="ts">
import { computed } from 'vue'

import { cn } from '@/lib/utils'

interface Option {
  label: string
  value: string | number
}

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array as () => Option[], default: () => [] },
  placeholder: { type: String, default: '请选择' },
  disabled: { type: Boolean, default: false },
  size: { type: String, default: 'md' },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: string | number): void }>()

const classes = computed(() =>
  cn(
    'h-9 w-full appearance-none rounded-lg border border-input bg-background px-3 pr-8 text-sm text-foreground shadow-xs outline-none',
    'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
    'disabled:cursor-not-allowed disabled:opacity-50',
    props.size === 'sm' && 'h-8 text-xs'
  )
)
</script>

<template>
  <div class="relative">
    <select
      :class="classes"
      :value="modelValue"
      :disabled="disabled"
      @change="emits('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option value="" disabled hidden>{{ placeholder }}</option>
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <svg
      class="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
</template>
