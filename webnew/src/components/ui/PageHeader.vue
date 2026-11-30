<script setup lang="ts">
import type { Component, PropType } from 'vue'

defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  icon: {
    // lucide-vue-next 的图标是函数式组件，运行时类型为 Function。
    type: [Object, Function] as PropType<Component | undefined>,
    default: undefined,
  },
})
</script>

<template>
  <div>
    <div v-if="$slots.breadcrumb" class="mb-2 sm:mb-3">
      <slot name="breadcrumb" />
    </div>

    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:gap-x-4">
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <component v-if="icon" :is="icon" class="size-4 shrink-0 text-muted-foreground" />
          <h1 class="truncate text-base font-bold tracking-tight sm:text-lg">{{ title }}</h1>
        </div>
        <p v-if="description" class="mt-1 truncate text-xs text-muted-foreground">
          {{ description }}
        </p>
      </div>
      <div class="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-x-4">
        <slot name="actions" />
      </div>
    </div>

    <div v-if="$slots.footer" class="mt-3">
      <slot name="footer" />
    </div>
  </div>
</template>
