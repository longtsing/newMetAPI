<script setup lang="ts">
import { computed } from 'vue'

import EmptyState from './EmptyState.vue'

export interface Column {
  key: string
  label: string
  align?: 'left' | 'right' | 'center'
  width?: string
  class?: string
  hideOnMobile?: boolean
  /** 横向滚动时固定在右侧（用于操作列） */
  sticky?: boolean
}

const props = defineProps({
  columns: { type: Array as () => Column[], required: true },
  rows: { type: Array as () => any[], default: () => [] },
  loading: { type: Boolean, default: false },
  rowKey: { type: String, default: 'id' },
  emptyTitle: { type: String, default: '暂无数据' },
  emptyDescription: { type: String, default: '' },
  minWidth: { type: String, default: '640px' },
  /** 允许点击表头排序的列 key。 */
  sortable: { type: Array as () => string[], default: () => [] },
  sortKey: { type: String, default: '' },
  sortOrder: { type: String as () => 'asc' | 'desc', default: 'asc' },
})

const emits = defineEmits<{ (event: 'sort', key: string): void }>()

const keyOf = (row: any, index: number) => {
  const value = row[props.rowKey]
  return value === undefined || value === null ? index : String(value)
}

const alignClass = (align?: Column['align']) =>
  align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'

const skeletonRows = computed(() => Array.from({ length: 6 }, (_, index) => index))
</script>

<template>
  <div class="relative">
    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-sm" :style="{ minWidth }">
        <thead>
          <tr class="border-b border-border bg-[var(--table-header)]">
            <th
              v-for="column in columns"
              :key="column.key"
              :style="{ width: column.width }"
              :class="[
                'px-3 py-2.5 text-xs font-medium text-muted-foreground whitespace-nowrap',
                alignClass(column.align),
                column.hideOnMobile && 'hidden md:table-cell',
                column.sticky && 'sticky right-0 z-10 bg-[var(--table-header)]',
              ]"
            >
              <button
                v-if="sortable.includes(column.key)"
                type="button"
                class="inline-flex items-center gap-1 transition-colors hover:text-foreground"
                @click="emits('sort', column.key)"
              >
                {{ column.label }}
                <span class="text-[10px] opacity-70">
                  <template v-if="sortKey === column.key">{{ sortOrder === 'asc' ? '▲' : '▼' }}</template>
                  <template v-else>↕</template>
                </span>
              </button>
              <template v-else>{{ column.label }}</template>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td :colspan="columns.length" class="px-4 py-4">
              <div class="space-y-2">
                <div
                  v-for="index in skeletonRows"
                  :key="index"
                  class="skeleton-shimmer h-8 rounded-lg"
                />
              </div>
            </td>
          </tr>
          <template v-else-if="rows.length">
            <tr
              v-for="(row, index) in rows"
              :key="keyOf(row, index)"
              class="border-b border-border/70 transition-colors last:border-b-0 hover:bg-accent/40"
            >
              <td
                v-for="column in columns"
                :key="column.key"
                :class="[
                  'px-3 py-3 align-middle',
                  alignClass(column.align),
                  column.class,
                  column.hideOnMobile && 'hidden md:table-cell',
                  column.sticky &&
                    'sticky right-0 z-10 bg-[var(--card)] shadow-[-10px_0_14px_-10px_rgba(0,0,0,0.18)]',
                ]"
              >
                <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]" :index="index">
                  <span class="text-muted-foreground">
                    {{ row[column.key] ?? '—' }}
                  </span>
                </slot>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <EmptyState
      v-if="!loading && !rows.length"
      :title="emptyTitle"
      :description="emptyDescription"
    >
      <slot name="empty" />
    </EmptyState>
  </div>
</template>


