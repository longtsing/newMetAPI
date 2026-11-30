<script setup lang="ts">
import type { Component, PropType } from 'vue'

defineProps({
  label: { type: String, required: true },
  value: { type: String, required: true },
  hint: { type: String, default: '' },
  icon: {
    type: [Object, Function] as PropType<Component | undefined>,
    default: undefined,
  },
  accent: { type: String, default: 'var(--chart-1)' },
})
</script>

<template>
  <div class="card-surface group relative overflow-hidden p-5">
    <div
      class="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full opacity-[0.10] blur-2xl transition-opacity group-hover:opacity-20"
      :style="{ background: accent }"
    />
    <div class="flex items-start justify-between gap-3">
      <p class="text-xs font-medium tracking-wide text-muted-foreground">{{ label }}</p>
      <div
        v-if="icon"
        class="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground"
      >
        <component :is="icon" class="size-4" />
      </div>
    </div>
    <p class="mt-3 text-2xl font-semibold tracking-tight tabular-nums">{{ value }}</p>
    <p v-if="hint" class="mt-1 text-xs text-muted-foreground">{{ hint }}</p>
    <slot />
  </div>
</template>
