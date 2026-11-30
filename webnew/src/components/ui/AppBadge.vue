<script setup lang="ts">
import { computed, type PropType } from 'vue'

import { cn } from '@/lib/utils'

type Variant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'danger' | 'info'

const props = defineProps({
  variant: { type: String as PropType<Variant>, default: 'default' },
  dot: { type: Boolean, default: false },
})

const classes = computed(
  () =>
    ({
      default: 'bg-accent text-accent-foreground',
      secondary: 'bg-secondary text-secondary-foreground',
      outline: 'border border-border text-muted-foreground',
      success:
        'bg-[color-mix(in_oklch,var(--success)_14%,transparent)] text-success',
      warning:
        'bg-[color-mix(in_oklch,var(--warning)_16%,transparent)] text-warning',
      danger:
        'bg-[color-mix(in_oklch,var(--destructive)_14%,transparent)] text-destructive',
      info: 'bg-[color-mix(in_oklch,var(--info)_14%,transparent)] text-info',
    })[props.variant]
)
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        classes
      )
    "
  >
    <span v-if="dot" class="size-1.5 rounded-full bg-current opacity-80" />
    <slot />
  </span>
</template>
