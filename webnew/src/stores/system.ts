import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { BRAND } from '@/lib/brand'

export interface SystemStatus {
  version?: string
  system_name?: string
  logo?: string
  register_enabled?: boolean
  password_login_enabled?: boolean
  self_use_mode_enabled?: boolean
  oauth_github?: boolean
  github_oauth?: boolean
  docs_link?: string
  server_address?: string
  HeaderNavModules?: unknown
  header_nav_modules?: unknown
  faq?: unknown
  [key: string]: unknown
}

export const useSystemStore = defineStore('system', () => {
  const status = ref<SystemStatus | null>(null)
  const loading = ref(false)
  const loaded = ref(false)

  // 站点名称来自后台配置；配置为空或仍是历史版本遗留的名称时，按产品名称展示。
  const LEGACY_NAMES = new Set(['New API', 'new-api', 'newMetAPI'])
  const systemName = computed(() => {
    const configured = (status.value?.system_name || '').trim()
    if (!configured || LEGACY_NAMES.has(configured)) return BRAND.name
    return configured
  })
  // 后端 version 自带 v 前缀（例如 v0.0.0），展示时统一归一化；
  // 构建时没有注入版本号（0.0.0）则显示产品版本。
  const version = computed(() => {
    const raw = (status.value?.version || '').replace(/^v/, '').trim()
    if (!raw || raw === '0.0.0' || raw === '0.1.0') return BRAND.version
    return raw
  })
  const logo = computed(() => status.value?.logo || BRAND.logo)
  const registerEnabled = computed(
    () => status.value?.register_enabled !== false && !status.value?.self_use_mode_enabled
  )
  const passwordLoginEnabled = computed(
    () => status.value?.password_login_enabled !== false
  )

  async function load(force = false) {
    if (loading.value) return status.value
    if (loaded.value && !force) return status.value
    loading.value = true
    try {
      const { api } = await import('@/lib/api')
      const res = await api.get<{ success: boolean; data?: SystemStatus } & SystemStatus>(
        '/api/status',
        undefined,
        { skipAuthHandler: true }
      )
      const payload = (res as { data?: SystemStatus }).data ?? (res as SystemStatus)
      status.value = payload ?? null
      loaded.value = true
    } catch {
      status.value = null
    } finally {
      loading.value = false
    }
    return status.value
  }

  return {
    status,
    loading,
    loaded,
    systemName,
    version,
    logo,
    registerEnabled,
    passwordLoginEnabled,
    load,
  }
})
