<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Columns2, Copy, Rows3 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { toast } from '@/lib/toast'
import {
  copyableDiff,
  diffLines,
  foldRanges,
  sideBySideRows,
  type DiffLine,
  type DiffPart,
  type DiffRow,
} from './text-diff'

const props = withDefaults(
  defineProps<{
    before: string
    after: string
    label?: string
    emptyText?: string
    /** 默认展开的视图；统一视图更适合窄屏。 */
    view?: 'unified' | 'side'
    /** 折叠时变更行前后保留的上下文行数。 */
    context?: number
  }>(),
  { label: '源码差异', emptyText: '源码无变化', view: 'unified', context: 3 }
)

type ViewRow = {
  key: string
  changed: boolean
  line?: DiffLine
  before?: DiffLine
  after?: DiffLine
  hiddenCount?: number
  rangeKey?: string
}

const view = ref<'unified' | 'side'>(props.view)
const collapse = ref(true)
const expanded = ref<Set<string>>(new Set())

const lines = computed(() => diffLines(props.before, props.after))
const unchanged = computed(() => props.before === props.after)

const allRows = computed<ViewRow[]>(() => {
  if (view.value === 'unified') {
    return lines.value.map((line, index) => ({
      key: `u-${index}`,
      changed: line.kind !== 'same',
      line,
    }))
  }
  return sideBySideRows(lines.value).map((row: DiffRow, index) => ({
    key: `s-${index}`,
    changed: row.changed,
    before: row.before,
    after: row.after,
  }))
})

const visibleRows = computed<ViewRow[]>(() => {
  if (!collapse.value) return allRows.value
  const gaps = foldRanges(allRows.value, props.context)
  const gapByStart = new Map(gaps.map((gap) => [gap.start, gap]))
  const rows: ViewRow[] = []
  let index = 0
  while (index < allRows.value.length) {
    const gap = gapByStart.get(index)
    if (!gap) {
      rows.push(allRows.value[index]!)
      index += 1
      continue
    }
    const rangeKey = `gap-${gap.start}-${gap.end}`
    if (expanded.value.has(rangeKey)) {
      for (let i = gap.start; i < gap.end; i += 1) rows.push(allRows.value[i]!)
    } else {
      rows.push({
        key: rangeKey,
        changed: false,
        hiddenCount: gap.end - gap.start,
        rangeKey,
      })
    }
    index = gap.end
  }
  return rows
})

function toggleGap(key: string) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}

async function copyDiff() {
  const text = copyableDiff(lines.value)
  if (!text) {
    toast.info('没有可复制的差异')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    toast.success('差异已复制')
  } catch {
    toast.error('复制失败')
  }
}

function toggleView(next: 'unified' | 'side') {
  view.value = next
  expanded.value = new Set()
}

function prefixClass(kind: DiffLine['kind'] | undefined): string {
  if (kind === 'added') return 'bg-success/10 text-success'
  if (kind === 'removed') return 'bg-destructive/10 text-destructive'
  return ''
}

function partClass(part: DiffPart): string {
  if (part.kind === 'added') return 'bg-success/20 text-success'
  if (part.kind === 'removed') return 'bg-destructive/20 text-destructive line-through'
  return ''
}

function sign(kind: DiffLine['kind'] | undefined): string {
  if (kind === 'added') return '+'
  if (kind === 'removed') return '-'
  return ' '
}

function no(line: DiffLine | undefined): string {
  if (!line) return ''
  const value = view.value === 'unified' ? (line.afterNo ?? line.beforeNo) : line.beforeNo ?? line.afterNo
  return value ? String(value) : ''
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p v-if="label" class="text-xs font-medium text-muted-foreground">{{ label }}</p>
      <div v-else />
      <div class="flex flex-wrap items-center gap-1.5">
        <AppButton
          variant="ghost"
          size="sm"
          :title="view === 'unified' ? '切换并排视图' : '切换统一视图'"
          @click="toggleView(view === 'unified' ? 'side' : 'unified')"
        >
          <Columns2 v-if="view === 'unified'" class="size-3.5" />
          <Rows3 v-else class="size-3.5" />
          {{ view === 'unified' ? '并排' : '统一' }}
        </AppButton>
        <AppButton variant="ghost" size="sm" @click="collapse = !collapse">
          <Check v-if="!collapse" class="size-3.5" />
          {{ collapse ? '展开全部' : '折叠上下文' }}
        </AppButton>
        <AppButton variant="ghost" size="sm" :disabled="unchanged" @click="copyDiff">
          <Copy class="size-3.5" /> 复制差异
        </AppButton>
      </div>
    </div>

    <p
      v-if="unchanged"
      role="status"
      class="rounded-lg border border-border px-3 py-8 text-center text-xs text-muted-foreground"
    >
      {{ emptyText }}
    </p>

    <div
      v-else
      class="max-h-[28rem] overflow-auto rounded-lg border border-border bg-muted/30 font-mono text-[11px] leading-relaxed"
      :aria-label="label"
    >
      <template v-for="row in visibleRows" :key="row.key">
        <!-- 被折叠的上下文区间 -->
        <button
          v-if="row.hiddenCount"
          class="flex w-full items-center gap-2 border-y border-border/60 bg-muted/60 px-3 py-1 text-left text-[11px] text-muted-foreground hover:text-foreground"
          @click="row.rangeKey && toggleGap(row.rangeKey)"
        >
          <span>⋯ 展开 {{ row.hiddenCount }} 行上下文</span>
        </button>

        <!-- 统一视图 -->
        <div
          v-else-if="view === 'unified' && row.line"
          class="flex whitespace-pre-wrap px-2"
          :class="prefixClass(row.line.kind)"
        >
          <span class="mr-2 w-8 shrink-0 select-none text-right text-muted-foreground">{{ no(row.line) }}</span>
          <span class="w-3 shrink-0 select-none">{{ sign(row.line.kind) }}</span>
          <span class="min-w-0 break-all">
            <template v-if="row.line.parts">
              <span v-for="(part, index) in row.line.parts" :key="index" :class="partClass(part)">{{ part.text }}</span>
            </template>
            <template v-else>{{ row.line.text || ' ' }}</template>
          </span>
        </div>

        <!-- 并排视图 -->
        <div v-else-if="view === 'side'" class="grid grid-cols-2 divide-x divide-border/60">
          <div
            v-for="(side, index) in [row.before, row.after]"
            :key="index"
            class="flex min-w-0 whitespace-pre-wrap px-2"
            :class="prefixClass(side?.kind)"
          >
            <template v-if="side">
              <span class="mr-2 w-8 shrink-0 select-none text-right text-muted-foreground">
                {{ view === 'side' ? no(side) : '' }}
              </span>
              <span class="w-3 shrink-0 select-none">{{ sign(side.kind) }}</span>
              <span class="min-w-0 break-all">
                <template v-if="side.parts">
                  <span v-for="(part, partIndex) in side.parts" :key="partIndex" :class="partClass(part)">{{ part.text }}</span>
                </template>
                <template v-else>{{ side.text || ' ' }}</template>
              </span>
            </template>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
