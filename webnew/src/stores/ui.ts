import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

type ThemeMode = 'light' | 'dark' | 'system'

const THEME_KEY = 'newmetapi:theme'
const SIDEBAR_KEY = 'newmetapi:sidebar-collapsed'

function systemPrefersDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function readTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') return value
  } catch {
    // 存储不可用时按系统偏好处理
  }
  return 'system'
}

function applyTheme(mode: ThemeMode) {
  const resolved = mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode
  const root = document.documentElement
  root.classList.remove('light', 'dark')
  root.classList.add(resolved)
  root.style.colorScheme = resolved
}

export const useUiStore = defineStore('ui', () => {
  const themeMode = ref<ThemeMode>(readTheme())
  const resolvedTheme = ref<'light' | 'dark'>(
    themeMode.value === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : themeMode.value
  )
  const sidebarCollapsed = ref(
    (() => {
      try {
        return localStorage.getItem(SIDEBAR_KEY) === 'true'
      } catch {
        return false
      }
    })()
  )
  const mobileNavOpen = ref(false)

  const isDark = computed(() => resolvedTheme.value === 'dark')

  function setTheme(mode: ThemeMode) {
    themeMode.value = mode
    try {
      localStorage.setItem(THEME_KEY, mode)
    } catch {
      // 存储不可用，忽略
    }
    applyTheme(mode)
    resolvedTheme.value = mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode
  }

  function toggleTheme() {
    setTheme(isDark.value ? 'light' : 'dark')
  }

  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value
    try {
      localStorage.setItem(SIDEBAR_KEY, String(sidebarCollapsed.value))
    } catch {
      // 存储不可用，忽略
    }
  }

  function setMobileNav(open: boolean) {
    mobileNavOpen.value = open
  }

  watch(themeMode, (mode) => applyTheme(mode), { immediate: true })

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode.value === 'system') setTheme('system')
  })

  return {
    themeMode,
    resolvedTheme,
    isDark,
    sidebarCollapsed,
    mobileNavOpen,
    setTheme,
    toggleTheme,
    toggleSidebar,
    setMobileNav,
  }
})
