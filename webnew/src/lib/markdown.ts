import { marked } from 'marked'

marked.setOptions({
  gfm: true,
  breaks: false,
})

/** 渲染受信任的本地 Markdown 文档（内容随前端构建产物一起发布）。 */
export function renderMarkdown(source: string): string {
  return marked.parse(source, { async: false }) as string
}

/** 替换文档模板变量时转义 HTML，避免后端配置值注入文档。 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
