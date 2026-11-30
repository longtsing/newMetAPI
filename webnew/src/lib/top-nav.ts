/**
 * 顶部公开导航解析。
 *
 * 顶部导航由后端 /api/status 的 HeaderNavModules 控制，docs 支持外链。
 * 默认值与字段兼容逻辑在这个文件里集中处理。
 */
import type { SystemStatus } from '@/stores/system'

export interface TopNavLink {
  title: string
  /** 站内目标，支持带 redirect 的登录跳转。 */
  to?: string | { path: string; query: Record<string, string> }
  /** 外部文档链接。 */
  href?: string
  external?: boolean
}

interface ModuleAccess {
  enabled: boolean
  requireAuth: boolean
}

interface HeaderNavModules {
  home: boolean
  console: boolean
  pricing: ModuleAccess
  rankings: ModuleAccess
  docs: boolean
  about: boolean
}

const DEFAULTS: HeaderNavModules = {
  home: true,
  console: true,
  pricing: { enabled: true, requireAuth: false },
  rankings: { enabled: true, requireAuth: false },
  docs: true,
  about: true,
}

function parseBoolean(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'number') return raw === 1 ? true : raw === 0 ? false : fallback
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase()
    if (normalized === 'true' || normalized === '1') return true
    if (normalized === 'false' || normalized === '0') return false
  }
  return fallback
}

function parseAccess(raw: unknown, fallback: ModuleAccess): ModuleAccess {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const value = raw as Record<string, unknown>
    return {
      enabled: parseBoolean(value.enabled, fallback.enabled),
      requireAuth: parseBoolean(
        value.requireAuth ?? value.require_auth,
        fallback.requireAuth
      ),
    }
  }
  if (raw === undefined || raw === null) return { ...fallback }
  return { enabled: parseBoolean(raw, fallback.enabled), requireAuth: fallback.requireAuth }
}

function parseModules(raw: unknown): HeaderNavModules {
  const result: HeaderNavModules = {
    home: DEFAULTS.home,
    console: DEFAULTS.console,
    pricing: { ...DEFAULTS.pricing },
    rankings: { ...DEFAULTS.rankings },
    docs: DEFAULTS.docs,
    about: DEFAULTS.about,
  }
  if (!raw) return result

  let record: Record<string, unknown> | null = null
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    record = raw as Record<string, unknown>
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        record = parsed as Record<string, unknown>
      }
    } catch {
      return result
    }
  }
  if (!record) return result

  for (const [key, value] of Object.entries(record)) {
    if (key === 'pricing') result.pricing = parseAccess(value, DEFAULTS.pricing)
    else if (key === 'rankings') result.rankings = parseAccess(value, DEFAULTS.rankings)
    else if (key === 'home') result.home = parseBoolean(value, DEFAULTS.home)
    else if (key === 'console') result.console = parseBoolean(value, DEFAULTS.console)
    else if (key === 'docs') result.docs = parseBoolean(value, DEFAULTS.docs)
    else if (key === 'about') result.about = parseBoolean(value, DEFAULTS.about)
  }
  return result
}

export function externalDocsUrl(status: SystemStatus | null): string | undefined {
  const raw = status?.docs_link
  if (typeof raw !== 'string' || !raw.trim()) return undefined
  try {
    const url = new URL(raw, window.location.origin)
    if (!['http:', 'https:'].includes(url.protocol)) return undefined
    if (url.origin === window.location.origin) return undefined
    // 有些部署把 docs_link 配成站点根地址，这种链接没有文档价值，走内置文档页。
    if (!url.pathname || url.pathname === '/') return undefined
    const server = status?.server_address
    if (typeof server === 'string' && server.trim()) {
      try {
        const serverUrl = new URL(server.trim())
        if (url.origin === serverUrl.origin && url.pathname === '/') return undefined
      } catch {
        // 忽略无效的服务端地址配置。
      }
    }
    return url.toString()
  } catch {
    return undefined
  }
}

function guardedTarget(
  path: string,
  access: ModuleAccess,
  isSignedIn: boolean
): TopNavLink['to'] {
  if (access.requireAuth && !isSignedIn) {
    return { path: '/sign-in', query: { redirect: path } }
  }
  return path
}

export function resolveTopNavLinks(
  status: SystemStatus | null,
  isSignedIn: boolean
): TopNavLink[] {
  const modules = parseModules(
    status?.HeaderNavModules ?? status?.header_nav_modules
  )
  const links: TopNavLink[] = []

  if (modules.home) links.push({ title: '主页', to: '/' })
  if (modules.console) links.push({ title: '控制台', to: '/dashboard' })
  if (modules.pricing.enabled) {
    links.push({
      title: '模型广场',
      to: guardedTarget('/pricing', modules.pricing, isSignedIn),
    })
  }
  if (modules.rankings.enabled) {
    links.push({
      title: '排行榜',
      to: guardedTarget('/rankings', modules.rankings, isSignedIn),
    })
  }
  if (modules.docs) {
    const docs = externalDocsUrl(status)
    links.push(
      docs
        ? { title: '文档', href: docs, external: true }
        : { title: '文档', to: '/docs' }
    )
  }
  if (modules.about) links.push({ title: '关于', to: '/about' })
  return links
}
