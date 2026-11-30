/**
 * 源码差异算法：先按行做 LCS 对齐，再对相邻的新增/删除行做逐词（逐字符）LCS。
 * 安装预览与插件详情共用这一套比较结果。
 */

export type DiffKind = 'same' | 'added' | 'removed'

/** 一行级差异结果；beforeNo / afterNo 为对应源码的 1 基行号。 */
export type DiffLine = {
  kind: DiffKind
  text: string
  beforeNo?: number
  afterNo?: number
  /** 与对侧配对行做词级 LCS 后的片段；仅 changed 行有值。 */
  parts?: DiffPart[]
}

export type DiffPart = { kind: DiffKind; text: string }

/** 并排视图的一行：两侧可能只有一侧有内容。 */
export type DiffRow = {
  before?: DiffLine
  after?: DiffLine
  /** 该行所在区块是否为变更区（用于上下文折叠）。 */
  changed: boolean
}

// 单词、数字、地址保持整体；CJK 字符与标点各自成 token。
const TOKEN =
  /[\p{L}\p{N}_@.+-]*[\p{L}\p{N}_@+-](?<![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])|\s+|./gsu

const MAX_TOKENS = 2000

/**
 * 两个文本的逐词差异；任一侧 token 过多时返回 null（避免构造超大矩阵）。
 */
export function diffText(before: string, after: string): DiffPart[] | null {
  const left = before.match(TOKEN) ?? []
  const right = after.match(TOKEN) ?? []
  if (left.length > MAX_TOKENS || right.length > MAX_TOKENS) return null
  const width = right.length + 1
  const lengths = new Uint16Array((left.length + 1) * width)
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        left[i] === right[j]
          ? lengths[(i + 1) * width + j + 1] + 1
          : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1])
    }
  }
  const parts: DiffPart[] = []
  const push = (kind: DiffKind, text: string) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      push('same', left[i]!)
      i += 1
      j += 1
    } else if (
      i < left.length &&
      (j === right.length ||
        lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)
    ) {
      push('removed', left[i]!)
      i += 1
    } else {
      push('added', right[j]!)
      j += 1
    }
  }
  return parts
}

/** 为没有配对的一行构造单色片段，避免调用方再判空。 */
function wholeLine(kind: DiffKind, text: string): DiffPart[] {
  return [{ kind, text }]
}

/**
 * 按行 LCS 对齐 before / after，并为相邻的变更行补充词级差异。
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const left = before.split('\n')
  const right = after.split('\n')
  const n = left.length
  const m = right.length
  const width = m + 1
  const lengths = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        left[i] === right[j]
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
    }
  }
  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && left[i] === right[j]) {
      lines.push({ kind: 'same', text: left[i]!, beforeNo: i + 1, afterNo: j + 1 })
      i += 1
      j += 1
    } else if (
      j < m &&
      (i === n || lengths[i * width + j + 1]! >= lengths[(i + 1) * width + j]!)
    ) {
      lines.push({ kind: 'added', text: right[j]!, afterNo: j + 1 })
      j += 1
    } else {
      lines.push({ kind: 'removed', text: left[i]!, beforeNo: i + 1 })
      i += 1
    }
  }
  annotateInline(lines)
  return lines
}

/** 在一个连续的变更块内，按出现顺序配对删除行与新增行做词级 LCS。 */
function annotateInline(lines: DiffLine[]): void {
  let index = 0
  while (index < lines.length) {
    if (lines[index]!.kind === 'same') {
      index += 1
      continue
    }
    const start = index
    while (index < lines.length && lines[index]!.kind !== 'same') index += 1
    const removed = lines.slice(start, index).filter((line) => line.kind === 'removed')
    const added = lines.slice(start, index).filter((line) => line.kind === 'added')
    const pairs = Math.min(removed.length, added.length)
    for (let k = 0; k < pairs; k += 1) {
      const parts = diffText(removed[k]!.text, added[k]!.text)
      removed[k]!.parts = parts ?? wholeLine('removed', removed[k]!.text)
      added[k]!.parts = parts ?? wholeLine('added', added[k]!.text)
    }
    for (let k = pairs; k < removed.length; k += 1) {
      removed[k]!.parts = wholeLine('removed', removed[k]!.text)
    }
    for (let k = pairs; k < added.length; k += 1) {
      added[k]!.parts = wholeLine('added', added[k]!.text)
    }
  }
}

/** 把行级序列整理成并排视图的行：连续的删除/新增一一配对。 */
export function sideBySideRows(lines: DiffLine[]): DiffRow[] {
  const rows: DiffRow[] = []
  let pendingRemoved: DiffLine[] = []
  let pendingAdded: DiffLine[] = []

  const flush = () => {
    const count = Math.max(pendingRemoved.length, pendingAdded.length)
    for (let k = 0; k < count; k += 1) {
      rows.push({
        before: pendingRemoved[k],
        after: pendingAdded[k],
        changed: true,
      })
    }
    pendingRemoved = []
    pendingAdded = []
  }

  for (const line of lines) {
    if (line.kind === 'removed') pendingRemoved.push(line)
    else if (line.kind === 'added') pendingAdded.push(line)
    else {
      flush()
      rows.push({ before: line, after: line, changed: false })
    }
  }
  flush()
  return rows
}

/** 未被展开的连续相同行区间，供上下文折叠按钮使用。 */
export function foldRanges(rows: DiffRow[], context = 3): Array<{ start: number; end: number }> {
  const keep = new Set<number>()
  rows.forEach((row, index) => {
    if (!row.changed) return
    for (
      let i = Math.max(0, index - context);
      i <= Math.min(rows.length - 1, index + context);
      i += 1
    ) {
      keep.add(i)
    }
  })
  const ranges: Array<{ start: number; end: number }> = []
  let start = -1
  for (let i = 0; i <= rows.length; i += 1) {
    const hidden = i < rows.length && !keep.has(i)
    if (hidden && start < 0) start = i
    else if (!hidden && start >= 0) {
      ranges.push({ start, end: i })
      start = -1
    }
  }
  return ranges
}

/** 仅复制差异行（带 +/- 前缀）与必要的上下文，便于粘贴到评审意见。 */
export function copyableDiff(lines: DiffLine[]): string {
  return lines
    .filter((line) => line.kind !== 'same')
    .map((line) => {
      const prefix = line.kind === 'added' ? '+' : '-'
      return `${prefix}${line.text}`
    })
    .join('\n')
}
