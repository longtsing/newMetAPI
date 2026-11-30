/**
 * 对话思考内容处理：拆分流式增量、计时并决定折叠时机。
 * 支持独立的 reasoning_content 字段，以及内嵌在正文中的 <think>...</think> 标签。
 */

export interface ParsedThinkTags {
  visibleContent: string
  reasoning: string
  hasUnclosedTag: boolean
}

const THINK_OPEN = '<think>'
const THINK_CLOSE = '</think>'

/** 把 <think> 段从模型输出中剥离，流式未闭合时也能正确提取。 */
export function parseThinkTags(content: string): ParsedThinkTags {
  if (!content.includes(THINK_OPEN)) {
    return { visibleContent: content, reasoning: '', hasUnclosedTag: false }
  }

  const visible: string[] = []
  const reasoning: string[] = []
  let rest = content
  let hasUnclosedTag = false

  while (rest.length > 0) {
    const open = rest.indexOf(THINK_OPEN)
    if (open < 0) {
      visible.push(rest)
      break
    }
    if (open > 0) visible.push(rest.slice(0, open))
    rest = rest.slice(open + THINK_OPEN.length)
    const close = rest.indexOf(THINK_CLOSE)
    if (close < 0) {
      reasoning.push(rest)
      hasUnclosedTag = true
      break
    }
    reasoning.push(rest.slice(0, close))
    rest = rest.slice(close + THINK_CLOSE.length)
  }

  return {
    visibleContent: visible.join('').trim(),
    reasoning: reasoning.join('\n\n').trim(),
    hasUnclosedTag,
  }
}

/** 秒数向上取整。 */
export function thinkingSeconds(durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0
  return Math.ceil(durationMs / 1000)
}
