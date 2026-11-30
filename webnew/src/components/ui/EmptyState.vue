<script setup lang="ts">
defineProps({
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' },
})
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
    <div class="mb-1 flex size-12 items-center justify-center rounded-2xl bg-muted">
      <svg viewBox="0 0 24 24" class="size-6 text-muted-foreground" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M4 7h16M4 12h16M4 17h10" stroke-linecap="round" />
      </svg>
    </div>
    <p class="text-sm font-medium">{{ title }}</p>
    <p v-if="description" class="max-w-sm text-xs text-muted-foreground">{{ description }}</p>
    <slot />
  </div>
</template>
