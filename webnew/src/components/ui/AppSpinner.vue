<script setup lang="ts">
defineProps({
  size: { type: Number, default: 18 },
  label: { type: String, default: '加载中' },
})
</script>

<template>
  <span
    class="inline-block animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary"
    :style="{ width: `${size}px`, height: `${size}px` }"
    role="status"
    :aria-label="label"
  />
</template>
