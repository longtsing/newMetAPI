<script setup lang="ts">
import { computed } from 'vue'

import { cn } from '@/lib/utils'

const props = defineProps({
  page: { type: Number, default: 1 },
  pageSize: { type: Number, default: 20 },
  total: { type: Number, default: 0 },
  pageSizes: { type: Array as () => number[], default: () => [10, 20, 50, 100] },
})

const emits = defineEmits<{
  (event: 'update:page', value: number): void
  (event: 'update:pageSize', value: number): void
}>()

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const canPrev = computed(() => props.page > 1)
const canNext = computed(() => props.page < totalPages.value)
const rangeText = computed(() => {
  if (!props.total) return '共 0 条'
  const start = (props.page - 1) * props.pageSize + 1
  const end = Math.min(props.page * props.pageSize, props.total)
  return `第 ${start}-${end} 条，共 ${props.total} 条`
})

const btn =
  'inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-border px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40'
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3 pt-3">
    <p class="text-xs text-muted-foreground">{{ rangeText }}</p>
    <div class="flex items-center gap-2">
      <select
        :value="pageSize"
        class="h-8 rounded-lg border border-border bg-background px-2 text-xs outline-none"
        @change="emits('update:pageSize', Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="size in pageSizes" :key="size" :value="size">{{ size }} 条/页</option>
      </select>
      <button :class="cn(btn)" :disabled="!canPrev" @click="emits('update:page', page - 1)">
        上一页
      </button>
      <span class="text-xs text-muted-foreground">{{ page }} / {{ totalPages }}</span>
      <button :class="cn(btn)" :disabled="!canNext" @click="emits('update:page', page + 1)">
        下一页
      </button>
    </div>
  </div>
</template>
