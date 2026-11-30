/**
 * 后台自定义内容（主页 / 关于）的轻量渲染工具。
 * 内容由管理员在后端配置，支持 URL、HTML 和常见 Markdown 语法。
 */

export function isHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value.trim())) return false
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\w-]*\b[^>]*>/i.test(value.trim())
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inline(text: string): string {
  let out = escapeHtml(text)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  )
  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-muted px-1 py-0.5">$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  return out
}

/** 渲染后台配置的 Markdown 子集，避免引入额外依赖。 */
export function renderMarkdown(source: string): string {
  const normalized = source.replace(/\r\n?/g, '\n')
  const blocks: string[] = []
  const lines = normalized.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_match, lang: string, code: string) => {
    const token = `@@CODE_BLOCK_${blocks.length}@@`
    const language = lang ? ` data-language="${escapeHtml(lang)}"` : ''
    blocks.push(`<pre class="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 text-xs"${language}><code>${escapeHtml(code.trimEnd())}</code></pre>`)
    return token
  }).split('\n')

  const html: string[] = []
  let paragraph: string[] = []
  let listItems: string[] = []
  let listTag: 'ul' | 'ol' | null = null

  const flushParagraph = () => {
    if (!paragraph.length) return
    html.push(`<p class="my-3 leading-relaxed">${paragraph.map(inline).join('<br />')}</p>`)
    paragraph = []
  }
  const flushList = () => {
    if (!listTag || !listItems.length) return
    html.push(`<${listTag} class="my-3 list-disc space-y-1 pl-6 text-sm">${listItems.map((item) => `<li>${inline(item)}</li>`).join('')}</${listTag}>`)
    listTag = null
    listItems = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    const codeToken = line.match(/^@@CODE_BLOCK_(\d+)@@$/)
    if (codeToken) {
      flushParagraph()
      flushList()
      html.push(blocks[Number(codeToken[1])] ?? '')
      continue
    }
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flushParagraph()
      flushList()
      const level = heading[1]!.length
      html.push(`<h${level} class="mt-6 mb-2 font-semibold">${inline(heading[2]!)}</h${level}>`)
      continue
    }
    const unordered = line.match(/^\s*[-*]\s+(.*)$/)
    const ordered = line.match(/^\s*\d+\.\s+(.*)$/)
    if (unordered || ordered) {
      flushParagraph()
      const tag: 'ul' | 'ol' = unordered ? 'ul' : 'ol'
      if (listTag && listTag !== tag) flushList()
      listTag = tag
      listItems.push((unordered ?? ordered)![1]!)
      continue
    }
    flushList()
    const quote = line.match(/^>\s?(.*)$/)
    if (quote) {
      flushParagraph()
      html.push(`<blockquote class="my-3 border-l-2 border-primary/40 pl-4 text-muted-foreground">${inline(quote[1]!)}</blockquote>`)
      continue
    }
    paragraph.push(line)
  }
  flushParagraph()
  flushList()
  return html.join('\n')
}
