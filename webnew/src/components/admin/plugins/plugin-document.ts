/**
 * 市场插件 README / CHANGELOG 文档的解析与下载。
 * 外部文档始终按不可信输入处理：只做安全 Markdown 子集渲染，不注入原始 HTML。
 */
import { renderMarkdown } from '@/lib/rich-content'
import {
  fetchFromPluginSite,
  findMarketplaceVersion,
  resolvePluginSourceUrl,
  type MarketplaceDocument,
  type MarketplacePlugin,
} from './marketplace'

const MAX_DOCUMENT_BYTES = 256 * 1024
const DOWNLOAD_TIMEOUT_MS = 30_000

export type PluginDocument = {
  markdown: string
  locale: string
  sourceUrl: string
  html: string
}

/** 应用语言别名 → 文档语言标签。 */
export function documentLocale(language: string): string {
  const normalized = language.trim().replaceAll('_', '-').toLowerCase()
  if (['zh', 'zhcn', 'zh-cn', 'zh-hans'].includes(normalized)) return 'zh-CN'
  if (['zhtw', 'zh-tw', 'zh-hant'].includes(normalized)) return 'zh-TW'
  try {
    return Intl.getCanonicalLocales(normalized)[0] ?? 'en'
  } catch {
    return 'en'
  }
}

type DocumentFile = {
  url: string
  name: string
  sourceUrl: string
  locale: string
}

function resolveFiles(
  indexUrl: string,
  document: MarketplaceDocument | undefined,
  baseName: 'README' | 'CHANGELOG',
  locale: string
): { canonical: DocumentFile | null; translation: DocumentFile | null } {
  if (!document) return { canonical: null, translation: null }
  const canonicalUrl = resolvePluginSourceUrl(indexUrl, document.path)
  const entry = locale !== 'en' ? document.translations?.[locale] : undefined
  const translationUrl = entry ? resolvePluginSourceUrl(indexUrl, entry.path) : null
  const canonical: DocumentFile | null = canonicalUrl
    ? { url: canonicalUrl, name: `${baseName}.md`, sourceUrl: document.sourceUrl ?? canonicalUrl, locale: 'en' }
    : null
  const translation: DocumentFile | null =
    entry && translationUrl
      ? { url: translationUrl, name: `${baseName}.${locale}.md`, sourceUrl: entry.sourceUrl ?? translationUrl, locale }
      : null
  return { canonical, translation }
}

/** 未显式列出 changelog 时，尝试与 plugin.js 同级的 CHANGELOG.md。 */
function fallbackChangelogUrl(
  indexUrl: string,
  plugin: MarketplacePlugin,
  version: string
): string | null {
  const entry = findMarketplaceVersion(plugin, version)
  if (!entry) return null
  const source = resolvePluginSourceUrl(indexUrl, entry.path)
  if (!source) return null
  try {
    const url = new URL(source)
    if (url.username || url.password || !url.pathname.endsWith('/plugin.js')) return null
    return new URL('CHANGELOG.md', url).href
  } catch {
    return null
  }
}

async function download(file: DocumentFile, signal: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  const combined = AbortSignal.any([signal, timeout])
  let response: Response
  try {
    response = await fetchFromPluginSite(file.url, {
      signal: combined,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error('文档下载失败')
  }
  if (response.status === 404) return null
  if (!response.ok || !response.body) throw new Error(`文档下载失败（HTTP ${response.status}）`)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_DOCUMENT_BYTES) throw new Error('文档超过大小限制')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('文档编码无效')
  }
}

/** 去掉 YAML front matter，只保留 Markdown 正文。 */
export function stripFrontMatter(text: string): string {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  if (lines[0]?.trim() !== '---') return text
  const end = lines.indexOf('---', 1)
  if (end < 1) return text
  return lines.slice(end + 1).join('\n')
}

function toDocument(file: DocumentFile, text: string): PluginDocument {
  const markdown = stripFrontMatter(text).trim()
  return { markdown, locale: file.locale, sourceUrl: file.sourceUrl, html: renderMarkdown(markdown) }
}

/**
 * 加载指定版本的文档；优先读者语言，缺失时回退英文。null 表示该版本没有文档。
 */
export async function fetchPluginDocument(options: {
  indexUrl: string
  plugin: MarketplacePlugin
  version: string
  kind: 'README' | 'CHANGELOG'
  language: string
  signal: AbortSignal
}): Promise<PluginDocument | null> {
  const locale = documentLocale(options.language)
  const entry = findMarketplaceVersion(options.plugin, options.version)
  const document = options.kind === 'README' ? entry?.readme : entry?.changelog
  let files = resolveFiles(options.indexUrl, document, options.kind, locale)
  if (!files.canonical && options.kind === 'CHANGELOG') {
    const url = fallbackChangelogUrl(options.indexUrl, options.plugin, options.version)
    if (url) {
      files = {
        canonical: { url, name: 'CHANGELOG.md', sourceUrl: url, locale: 'en' },
        translation: null,
      }
    }
  }
  if (files.translation) {
    try {
      const text = await download(files.translation, options.signal)
      if (text !== null) return toDocument(files.translation, text)
    } catch {
      // 翻译缺失或无效时回退英文。
    }
  }
  if (!files.canonical) return null
  const text = await download(files.canonical, options.signal)
  return text === null ? null : toDocument(files.canonical, text)
}
