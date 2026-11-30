/**
 * 插件图标 sidecar 工具：图标字节独立于源码上传，保证 diff 与评审可读。
 * 图标文件按插件站点的相对路径单独拉取，不混在源码包里。
 */
import { fetchFromPluginSite } from './marketplace'

/** 网关对上传图标的大小上限。 */
export const MAX_PLUGIN_ICON_BYTES = 512 * 1024

export type PluginIconMediaType = 'image/png' | 'image/svg+xml'

/** 按扩展名判定媒体类型；部分浏览器对 SVG 的 file.type 为空或厂商特定值。 */
export function pluginIconMediaType(fileName: string): PluginIconMediaType | null {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.png')) return 'image/png'
  return null
}

export type PluginIconFileFailure = 'unsupported_type' | 'too_large'

export class PluginIconFileError extends Error {
  constructor(public reason: PluginIconFileFailure) {
    super(reason)
    this.name = 'PluginIconFileError'
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode.apply(null, Array.from(bytes.slice(i, i + 8192)))
  }
  return btoa(out)
}

/** 把用户选择的图标编码成上传接口使用的 data URI。 */
export async function encodePluginIconFile(file: File): Promise<string> {
  const mediaType = pluginIconMediaType(file.name)
  if (!mediaType) throw new PluginIconFileError('unsupported_type')
  if (file.size > MAX_PLUGIN_ICON_BYTES) throw new PluginIconFileError('too_large')
  const bytes = new Uint8Array(await file.arrayBuffer())
  return `data:${mediaType};base64,${bytesToBase64(bytes)}`
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const SVG_HEAD = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype[^>]*>\s*)?<svg[\s/>]/i

/** 按字节识别 PNG / SVG；其他内容返回 null。 */
function sniffPluginIconMediaType(bytes: Uint8Array): PluginIconMediaType | null {
  if (PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return 'image/png'
  const head = new TextDecoder().decode(bytes.subarray(0, 1024)).replace(/^\uFEFF/, '')
  return SVG_HEAD.test(head) ? 'image/svg+xml' : null
}

export type FetchPluginIconOptions = {
  /** 索引声明的摘要；不一致时返回 null，绝不展示或上传被替换的文件。 */
  sha256?: string
  fetchImpl?: typeof fetch
}

/**
 * 从市场索引仓库拉取 sidecar 图标并转成 data URI，同时用于展示与安装请求。
 * 失败、超大小、非 SVG/PNG 或摘要不匹配时一律返回 null：图标不应阻断安装。
 */
export async function fetchPluginIconDataUri(
  url: string,
  options: FetchPluginIconOptions = {}
): Promise<string | null> {
  let pathname: string
  try {
    pathname = new URL(url).pathname
  } catch {
    return null
  }
  const declared = pluginIconMediaType(pathname)
  // 社区文件以摘要命名、没有扩展名，按字节识别。
  if (!declared && /\.[^/]*$/.test(pathname)) return null
  const fetchImpl = options.fetchImpl ?? fetchFromPluginSite
  let response: Response
  try {
    response = await fetchImpl(url, { cache: 'no-cache' })
  } catch {
    return null
  }
  if (!response.ok) return null
  try {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length === 0 || bytes.length > MAX_PLUGIN_ICON_BYTES) return null
    const mediaType = declared ?? sniffPluginIconMediaType(bytes)
    if (!mediaType) return null
    const expected = options.sha256?.trim().toLowerCase()
    if (expected) {
      const actual = await sha256Hex(bytes)
      if (actual !== null && actual !== expected) return null
    }
    return `data:${mediaType};base64,${bytesToBase64(bytes)}`
  } catch {
    return null
  }
}

/** 网关存放插件 sidecar 图标的位置。 */
export function pluginIconUrl(key: string, version?: string): string {
  const base = `/api/plugin/task/${encodeURIComponent(key)}/icon`
  return version ? `${base}?version=${encodeURIComponent(version)}` : base
}
