<script setup lang="ts">
import { computed } from 'vue'

import { dismiss, toastState } from '@/lib/toast'
import { cn } from '@/lib/utils'

const items = computed(() => toastState.items)

const iconByVariant: Record<string, string> = {
  success: 'M20 6 9 17l-5-5',
  error: 'M18 6 6 18M6 6l12 12',
  warning: 'M12 9v4m0 4h.01M10.3 3.9 1.8 17.1A2 2 0 0 0 3.5 20h17a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z',
  info: 'M12 8h.01M12 12v5',
  default: 'M12 8h.01M12 12v5',
}

const accent: Record<string, string> = {
  success: 'text-success',
  error: 'text-destructive',
  warning: 'text-warning',
  info: 'text-info',
  default: 'text-muted-foreground',
}
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-end gap-2 p-4 sm:p-6">
    <TransitionGroup
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-2"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="opacity-0 translate-y-1"
    >
      <div
        v-for="item in items"
        :key="item.id"
        class="card-surface pointer-events-auto flex w-full max-w-sm items-start gap-3 p-3.5 shadow-lg"
        role="status"
      >
        <div :class="cn('mt-0.5 flex size-5 shrink-0 items-center justify-center', accent[item.variant])">
          <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
            <path :d="iconByVariant[item.variant]" stroke-linecap="round" />
          </svg>
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium leading-snug">{{ item.title }}</p>
          <p v-if="item.description" class="mt-0.5 text-xs text-muted-foreground">
            {{ item.description }}
          </p>
        </div>
        <button
          class="text-muted-foreground transition-colors hover:text-foreground"
          aria-label="关闭提示"
          @click="dismiss(item.id)"
        >
          <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
