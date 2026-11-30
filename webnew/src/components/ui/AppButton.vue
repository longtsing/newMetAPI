<script setup lang="ts">
import { computed, type PropType } from 'vue'

import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'link'
type Size = 'sm' | 'md' | 'lg' | 'icon'

const props = defineProps({
  variant: { type: String as PropType<Variant>, default: 'primary' },
  size: { type: String as PropType<Size>, default: 'md' },
  loading: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  block: { type: Boolean, default: false },
  type: { type: String as PropType<'button' | 'submit' | 'reset'>, default: 'button' },
})

const emits = defineEmits<{ (event: 'click', value: MouseEvent): void }>()

const variantClass = computed(
  () =>
    ({
      primary: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
      secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
      outline:
        'border border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground',
      ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
      destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
      link: 'text-primary underline-offset-4 hover:underline',
    })[props.variant]
)

const sizeClass = computed(
  () =>
    ({
      sm: 'h-8 gap-1.5 px-3 text-xs',
      md: 'h-9 gap-2 px-4 text-sm',
      lg: 'h-10 gap-2 px-5 text-sm',
      icon: 'size-9 p-0',
    })[props.size]
)

const classes = computed(() =>
  cn(
    'inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors outline-none select-none',
    'focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50',
    variantClass.value,
    sizeClass.value,
    props.block && 'w-full',
    'active:scale-[0.985]'
  )
)

function onClick(event: MouseEvent) {
  if (props.loading || props.disabled) {
    event.preventDefault()
    return
  }
  emits('click', event)
}
</script>

<template>
  <button :type="type" :class="classes" :disabled="disabled || loading" @click="onClick">
    <span
      v-if="loading"
      class="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden="true"
    />
    <slot />
  </button>
</template>
