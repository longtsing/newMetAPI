import type { ChannelItem } from '@/types/channel'

export type PriorityPosition = 'before' | 'after' | 'same'

export interface PriorityDrop {
  id: number
  target_id: number
  position: PriorityPosition
}

export interface PriorityChange {
  id: number
  previous: number | null
  priority: number | null
}

export interface PriorityOrder {
  revision: string
  items: Array<{ id: number; priority: number | null }>
  changes: PriorityChange[]
}

/**
 * 计算一次拖拽插入后的展示顺序（不改变数据，仅用于预览）。
 * 位置语义：before/after 以“降序优先级”为基准，same 加入同优先级层。
 */
export function previewPriorityDrop(
  rows: ChannelItem[],
  drop: PriorityDrop,
  desc: boolean
): ChannelItem[] {
  const moving = rows.find((row) => row.id === drop.id)
  const target = rows.find((row) => row.id === drop.target_id)
  if (!moving || !target || moving.id === target.id) return rows

  const remaining = rows.filter((row) => row.id !== moving.id)
  const tier = target.priority ?? 0
  const indices = remaining.flatMap((row, index) =>
    (row.priority ?? 0) === tier ? [index] : []
  )
  let index = indices[0] ?? remaining.length
  if (drop.position === 'same') {
    index =
      indices.find((i) => remaining[i].id < moving.id) ??
      (indices.at(-1) ?? -1) + 1
  } else if ((drop.position === 'after') === desc) {
    index = (indices.at(-1) ?? -1) + 1
  }
  remaining.splice(index, 0, moving)
  return remaining
}

/** 用服务端预览结果里的新优先级重排列表。 */
export function applyPriorityPreview(
  rows: ChannelItem[],
  order: PriorityOrder,
  desc: boolean
): ChannelItem[] {
  const priorities = new Map(
    (order.items ?? []).map((item) => [item.id, item.priority])
  )
  return rows
    .map((row) => ({
      ...row,
      priority: priorities.get(row.id) ?? row.priority ?? 0,
    }))
    .sort(
      (a, b) =>
        ((a.priority ?? 0) - (b.priority ?? 0)) * (desc ? -1 : 1) ||
        b.id - a.id
    )
}

/** 把保存结果转换为可再次提交的撤销指令。 */
export function toRestoreChanges(order: PriorityOrder): PriorityChange[] {
  return (order.changes ?? []).map((change) => ({
    id: change.id,
    previous: change.priority,
    priority: change.previous,
  }))
}

/** 从接口返回的 order 归一化出完整结构。 */
export function normalizePriorityOrder(
  raw: Record<string, unknown> | undefined,
  fallbackRevision = ''
): PriorityOrder | null {
  if (!raw) return null
  const items = Array.isArray(raw.items)
    ? raw.items
        .map((item) => {
          const row = item as Record<string, unknown>
          const id = Number(row.id)
          const priority =
            row.priority === null || row.priority === undefined
              ? null
              : Number(row.priority)
          return Number.isFinite(id) ? { id, priority } : null
        })
        .filter((item): item is { id: number; priority: number | null } => !!item)
    : []
  const changes = Array.isArray(raw.changes)
    ? raw.changes
        .map((item) => {
          const row = item as Record<string, unknown>
          const id = Number(row.id)
          const toNum = (value: unknown): number | null =>
            value === null || value === undefined ? null : Number(value)
          return Number.isFinite(id)
            ? { id, previous: toNum(row.previous), priority: toNum(row.priority) }
            : null
        })
        .filter((item): item is PriorityChange => !!item)
    : []
  return {
    revision: typeof raw.revision === 'string' ? raw.revision : fallbackRevision,
    items,
    changes,
  }
}
