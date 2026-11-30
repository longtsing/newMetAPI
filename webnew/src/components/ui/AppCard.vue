<script setup lang="ts">
import { cn } from '@/lib/utils'

defineProps({
  class: { type: String, default: '' },
  padded: { type: Boolean, default: true },
})
</script>

<template>
  <div :class="cn('card-surface', padded && 'p-5', $props.class)">
    <slot />
  </div>
</template>
