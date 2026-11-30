/**
 * 插件市场的索引解析、来源判定与安装包下载逻辑。
 * 索引内容来自外部，全部按不可信输入处理：只保留展示所需字段，
 * 并限制下载地址必须同源、索引版本必须受支持。
 */

export const SUPPORTED_INDEX_VERSION = 1
export const SUPPORTED_PLUGIN_KIND = 'task'

export const DEFAULT_MARKETPLACE_INDEX_URL =
  'https://www.newapi.ai/api/v1/plugins/index.json'
export const COMMUNITY_MARKETPLACE_INDEX_URL =
  'https://www.newapi.ai/api/v1/community/index.json'

export type MarketplaceSource = {
  name: string
  index_url: string
}

export type MarketplaceDocumentFile = {
  path: string
  sha256?: string
  sourceUrl?: string
}

export type MarketplaceDocument = MarketplaceDocumentFile & {
  translations?: Record<string, MarketplaceDocumentFile>
}

export type MarketplaceIndexVersion = {
  version: string
  path: string
  sha256?: string
  minApiVersion?: number
  kind?: string
  allowedHosts?: string[]
  baseUrl?: string
  auth?: string
  readme?: MarketplaceDocument
  changelog?: MarketplaceDocument
}

export type MarketplacePlugin = {
  key: string
  name: string
  code?: string
  author?: { login: string; url?: string }
  repo?: string
  website?: string
  icon?: string
  iconFile?: { path: string; sha256?: string }
  description?: string | Record<string, string>
  channelTypes?: number[]
  models?: string[]
  installs30d?: number
  recommended?: boolean
  sortPriority?: number
  task?: boolean
  provider?: boolean
  transform?: boolean
  latest: string
  versions: MarketplaceIndexVersion[]
}

export type MarketplaceRevokedEntry = {
  sha256: string
  key?: string
  reason?: string | Record<string, string>
}

export type MarketplaceIndex = {
  indexVersion: number
  name: string
  plugins: MarketplacePlugin[]
  revoked: MarketplaceRevokedEntry[]
}

export type MarketplaceSourceKind = 'official' | 'community' | 'third_party'

export type InstalledPlugin = {
  meta: { key: string; version: string }
  source: string
  enabled: boolean
  source_hash: string
  factory_meta?: { version: string }
}

export type InstallState =
  | { status: 'not_installed' }
  | { status: 'up_to_date'; installedVersion: string }
  | { status: 'upgradable'; installedVersion: string; latestVersion: string }
  | { status: 'diverged'; installedVersion: string; latestVersion: string }

export type MarketplaceUpdate = {
  plugin: MarketplacePlugin
  installed: InstalledPlugin
  target: MarketplaceIndexVersion
  skip?: 'disabled' | 'revoked' | 'unverified' | 'modified'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  if (!value.every((item) => typeof item === 'string' && item.length > 0)) return undefined
  return value
}

function numberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items = value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
  return items.length > 0 ? items : undefined
}

function safeWebsite(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const url = new URL(value.trim())
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString()
  } catch {
    // 相对路径片段（如 GitHub 的 owner/repo）按原文保留。
    if (/^[\w./-]{1,200}$/.test(value.trim())) return value.trim()
  }
  return undefined
}

function parseDescription(value: unknown): string | Record<string, string> | undefined {
  if (typeof value === 'string') return value
  if (!isRecord(value)) return undefined
  const mapped: Record<string, string> = {}
  for (const [key, text] of Object.entries(value)) {
    if (typeof text === 'string') mapped[key] = text
  }
  return Object.keys(mapped).length ? mapped : undefined
}

function parseDocumentFile(value: unknown): MarketplaceDocumentFile | undefined {
  if (!isRecord(value)) return undefined
  const path = typeof value.path === 'string' ? value.path.trim() : ''
  if (!path) return undefined
  let sha256: string | undefined
  if (value.sha256 != null) {
    if (typeof value.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(value.sha256)) return undefined
    sha256 = value.sha256.toLowerCase()
  }
  let sourceUrl: string | undefined
  if (typeof value.sourceUrl === 'string') {
    const page = value.sourceUrl.trim()
    const normalized = /^http:\/\//i.test(page) ? `https://${page.slice(7)}` : page
    if (safeWebsite(normalized)) sourceUrl = page
  }
  return { path, sha256, sourceUrl }
}

function parseDocument(value: unknown): MarketplaceDocument | undefined {
  const file = parseDocumentFile(value)
  if (!file) return undefined
  if (!isRecord(value) || !isRecord(value.translations)) return file
  const translations: Record<string, MarketplaceDocumentFile> = {}
  let count = 0
  for (const [tag, entry] of Object.entries(value.translations)) {
    if (count >= 10) break
    const translation = parseDocumentFile(entry)
    if (!translation || tag === 'en') continue
    translations[tag] = translation
    count++
  }
  return count ? { ...file, translations } : file
}

function parseVersion(candidate: unknown): MarketplaceIndexVersion | undefined {
  if (!isRecord(candidate)) return undefined
  const version = typeof candidate.version === 'string' ? candidate.version.trim() : ''
  const path = typeof candidate.path === 'string' ? candidate.path.trim() : ''
  if (!version || !path) return undefined
  const kind = typeof candidate.kind === 'string' ? candidate.kind.trim() : ''
  if (kind && kind !== SUPPORTED_PLUGIN_KIND) return undefined
  return {
    version,
    path,
    sha256: typeof candidate.sha256 === 'string' ? candidate.sha256.trim() : undefined,
    minApiVersion: Number.isFinite(Number(candidate.minApiVersion)) ? Number(candidate.minApiVersion) : undefined,
    kind: kind || undefined,
    allowedHosts: stringArray(candidate.allowedHosts),
    baseUrl: typeof candidate.baseUrl === 'string' && candidate.baseUrl.trim() ? candidate.baseUrl.trim() : undefined,
    auth: typeof candidate.auth === 'string' ? candidate.auth : undefined,
    readme: parseDocument(candidate.readme),
    changelog: parseDocument(candidate.changelog),
  }
}

function parsePlugin(entry: unknown): MarketplacePlugin | null {
  if (!isRecord(entry)) return null
  const key = typeof entry.key === 'string' ? entry.key.trim() : ''
  if (!key) return null
  const versions: MarketplaceIndexVersion[] = []
  if (Array.isArray(entry.versions)) {
    for (const candidate of entry.versions) {
      const version = parseVersion(candidate)
      if (version) versions.push(version)
    }
  }
  if (!versions.length) return null
  const declaredLatest = typeof entry.latest === 'string' ? entry.latest.trim() : ''
  const latest = versions.some((item) => item.version === declaredLatest) ? declaredLatest : versions[0].version

  let icon: string | undefined
  if (typeof entry.icon === 'string') {
    const trimmed = entry.icon.trim()
    if (trimmed && trimmed.length <= 128 && !trimmed.startsWith('data:') && !trimmed.includes('://')) icon = trimmed
  }
  let iconFile: MarketplacePlugin['iconFile']
  if (isRecord(entry.iconFile)) {
    const iconPath = typeof entry.iconFile.path === 'string' ? entry.iconFile.path.trim() : ''
    if (/\.(svg|png)$/i.test(iconPath) || /\/[^./]+$/.test(iconPath)) {
      iconFile = {
        path: iconPath,
        sha256: typeof entry.iconFile.sha256 === 'string' ? entry.iconFile.sha256.trim() : undefined,
      }
    }
  }
  const author = isRecord(entry.author) && typeof entry.author.login === 'string' && entry.author.login.trim()
    ? { login: entry.author.login.trim(), url: safeWebsite(entry.author.url) }
    : undefined

  return {
    key,
    name: typeof entry.name === 'string' && entry.name ? entry.name : key,
    code: typeof entry.code === 'string' && entry.code.trim() ? entry.code.trim() : undefined,
    author,
    repo: safeWebsite(entry.repo),
    website: safeWebsite(entry.website),
    icon,
    iconFile,
    description: parseDescription(entry.description),
    channelTypes: numberArray(entry.channelTypes),
    models: stringArray(entry.models),
    installs30d: typeof entry.installs30d === 'number' && Number.isSafeInteger(entry.installs30d) && entry.installs30d >= 0 ? entry.installs30d : undefined,
    recommended: entry.recommended === true,
    sortPriority: typeof entry.sortPriority === 'number' && Number.isInteger(entry.sortPriority) ? entry.sortPriority : 0,
    task: typeof entry.task === 'boolean' ? entry.task : undefined,
    provider: typeof entry.provider === 'boolean' ? entry.provider : undefined,
    transform: typeof entry.transform === 'boolean' ? entry.transform : undefined,
    latest,
    versions,
  }
}

function parseRevoked(value: unknown): MarketplaceRevokedEntry[] {
  if (!Array.isArray(value)) return []
  const entries: MarketplaceRevokedEntry[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const sha256 = typeof entry.sha256 === 'string' ? entry.sha256.trim().toLowerCase() : ''
    if (!/^[0-9a-f]{64}$/.test(sha256)) continue
    entries.push({
      sha256,
      key: typeof entry.key === 'string' ? entry.key : undefined,
      reason: parseDescription(entry.reason),
    })
  }
  return entries
}

export function parseMarketplaceIndex(payload: unknown): MarketplaceIndex {
  if (!isRecord(payload)) throw new Error('索引格式无效')
  const indexVersion = Number(payload.indexVersion)
  if (!Number.isFinite(indexVersion)) throw new Error('索引缺少 indexVersion')
  if (indexVersion > SUPPORTED_INDEX_VERSION) throw new Error(`不支持的索引版本 ${indexVersion}`)
  const plugins: MarketplacePlugin[] = []
  if (Array.isArray(payload.plugins)) {
    for (const entry of payload.plugins) {
      const plugin = parsePlugin(entry)
      if (plugin) plugins.push(plugin)
    }
  }
  plugins.sort((left, right) => {
    if (Boolean(left.recommended) !== Boolean(right.recommended)) return left.recommended ? -1 : 1
    const installs = (right.installs30d ?? 0) - (left.installs30d ?? 0)
    if (installs !== 0) return installs
    const priority = (right.sortPriority ?? 0) - (left.sortPriority ?? 0)
    if (priority !== 0) return priority
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
  })
  return {
    indexVersion,
    name: typeof payload.name === 'string' ? payload.name : '',
    plugins,
    revoked: parseRevoked(payload.revoked),
  }
}

/** 解析版本源码地址；跨站或非法协议一律拒绝。 */
export function resolvePluginSourceUrl(indexUrl: string, path: string): string | null {
  const trimmed = path.trim()
  if (!trimmed) return null
  let base: URL
  let resolved: URL
  try {
    base = new URL(indexUrl)
    resolved = new URL(trimmed, base)
  } catch {
    return null
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null
  if (resolved.origin !== base.origin) return null
  return resolved.toString()
}

export function marketplaceSourceKind(indexUrl: string): MarketplaceSourceKind {
  const normalized = indexUrl.trim()
  if (normalized === DEFAULT_MARKETPLACE_INDEX_URL) return 'official'
  if (normalized === COMMUNITY_MARKETPLACE_INDEX_URL) return 'community'
  return 'third_party'
}

export function findMarketplaceVersion(plugin: MarketplacePlugin, version: string) {
  return plugin.versions.find((entry) => entry.version === version)
}

export function deriveInstallState(plugin: MarketplacePlugin, installed: InstalledPlugin[]): InstallState {
  const match = installed.find((item) => item.meta.key === plugin.key)
  if (!match) return { status: 'not_installed' }
  const installedVersion = match.meta.version
  if (installedVersion === plugin.latest) return { status: 'up_to_date', installedVersion }
  if (!plugin.versions.some((entry) => entry.version === installedVersion)) {
    return { status: 'diverged', installedVersion, latestVersion: plugin.latest }
  }
  return { status: 'upgradable', installedVersion, latestVersion: plugin.latest }
}

export function marketplaceBuiltInVersion(installed?: InstalledPlugin): string | undefined {
  if (!installed) return undefined
  if (installed.source === 'factory') return installed.meta.version
  return installed.factory_meta?.version
}

export function isStaleFactoryOverride(item: InstalledPlugin): boolean {
  return item.source === 'override_over_factory' && item.factory_meta != null && item.factory_meta.version !== item.meta.version
}

export function indexHasIntegrityHashes(index: MarketplaceIndex): boolean {
  return index.plugins.length > 0 && index.plugins.every((plugin) => plugin.versions.every((version) => Boolean(version.sha256)))
}

export function findRevokedEntry(index: MarketplaceIndex | undefined, sourceHash: string | undefined) {
  const hash = sourceHash?.trim().toLowerCase()
  if (!hash) return undefined
  return index?.revoked?.find((entry) => entry.sha256 === hash)
}

export function getMarketplaceUpdates(index: MarketplaceIndex, installed: InstalledPlugin[]): MarketplaceUpdate[] {
  const updates: MarketplaceUpdate[] = []
  const byKey = new Map(installed.map((item) => [item.meta.key, item]))
  for (const plugin of index.plugins) {
    const local = byKey.get(plugin.key)
    if (!local || local.meta.version === plugin.latest) continue
    byKey.delete(plugin.key)
    const current = findMarketplaceVersion(plugin, local.meta.version)
    const target = findMarketplaceVersion(plugin, plugin.latest)
    if (!current || !target) continue
    let skip: MarketplaceUpdate['skip']
    if (findRevokedEntry(index, local.source_hash) || findRevokedEntry(index, target.sha256)) skip = 'revoked'
    else if (!local.enabled) skip = 'disabled'
    else if (![current.sha256, target.sha256, local.source_hash].every((hash) => hash && /^[0-9a-f]{64}$/i.test(hash))) skip = 'unverified'
    else if (local.source_hash.toLowerCase() !== current.sha256?.toLowerCase()) skip = 'modified'
    updates.push({ plugin, installed: local, target, skip })
  }
  return updates
}

/** 通过 8 位插件代码查找插件：先查官方源索引，再查社区解析接口。 */
export async function findPluginByCode(
  code: string,
  officialSources: MarketplaceSource[],
  communitySource: MarketplaceSource | undefined,
  fetchIndex: (url: string) => Promise<MarketplaceIndex>
): Promise<{ source: MarketplaceSource; plugin: MarketplacePlugin } | null> {
  const wanted = code.trim()
  let failure: unknown = null
  for (const source of officialSources) {
    try {
      const index = await fetchIndex(source.index_url)
      const plugin = index.plugins.find((item) => item.code === wanted)
      if (plugin) return { source, plugin }
    } catch (error) {
      failure = error
    }
  }
  if (communitySource) {
    try {
      const url = new URL('resolve', communitySource.index_url)
      url.searchParams.set('code', wanted)
      const response = await fetchFromPluginSite(url.toString(), { cache: 'no-cache' })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const plugin = parseMarketplaceIndex(await response.json()).plugins[0]
      if (plugin) return { source: communitySource, plugin }
    } catch (error) {
      failure = error
    }
  }
  if (failure) throw failure
  return null
}

/** 索引/源码下载统一出口，凭据不随请求发送。 */
export function fetchFromPluginSite(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, { credentials: 'omit', ...init })
}

/** 浏览器端拉取索引。 */
export async function fetchMarketplaceIndex(indexUrl: string): Promise<MarketplaceIndex> {
  const response = await fetchFromPluginSite(indexUrl, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`源返回 HTTP ${response.status}`)
  return parseMarketplaceIndex(await response.json())
}

export async function sha256Hex(text: string): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
