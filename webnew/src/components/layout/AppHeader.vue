<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Bell,
  ChevronDown,
  ExternalLink,
  LogOut,
  Moon,
  PanelLeft,
  Search,
  Sun,
  UserRound,
  Wallet,
} from 'lucide-vue-next'

import AppDropdown from '@/components/ui/AppDropdown.vue'
import CommandPalette from './CommandPalette.vue'
import TopNavLinks from './TopNavLinks.vue'
import { api } from '@/lib/api'
import { formatQuota } from '@/lib/format'
import { BRAND } from '@/lib/brand'
import { resolveTopNavLinks } from '@/lib/top-nav'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'
import { useUiStore } from '@/stores/ui'

interface Notice {
  id?: number
  title?: string
  content?: string
  publish_date?: string
}

const router = useRouter()
const auth = useAuthStore()
const system = useSystemStore()
const ui = useUiStore()

const paletteOpen = ref(false)
const notices = ref<Notice[]>([])
const noticesLoaded = ref(false)

const brandName = computed(() => system.systemName || BRAND.name)
const brandLogo = computed(() => system.logo)
const siteLinks = computed(() => resolveTopNavLinks(system.status, auth.isSignedIn))

async function loadNotices() {
  if (noticesLoaded.value) return
  noticesLoaded.value = true
  try {
    const res = await api.get<{ success: boolean; data?: Notice[] }>('/api/notice')
    notices.value = Array.isArray(res.data) ? res.data : []
  } catch {
    notices.value = []
  }
}

function toggleSidebar() {
  if (window.innerWidth < 768) ui.setMobileNav(!ui.mobileNavOpen)
  else ui.toggleSidebar()
}

function go(path: string) {
  router.push(path)
}

async function signOut() {
  await auth.logout()
  router.push('/sign-in')
}

function onResize() {
  if (window.innerWidth >= 768) ui.setMobileNav(false)
}

onMounted(() => {
  window.addEventListener('resize', onResize)
  void system.load()
})
onBeforeUnmount(() => window.removeEventListener('resize', onResize))
</script>

<template>
  <header class="z-40 flex h-[var(--app-header-height)] w-full shrink-0 items-center gap-1.5 border-b border-border/60 bg-background/80 px-2 backdrop-blur sm:gap-2 sm:px-3">
    <button
      class="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      aria-label="切换侧边栏"
      @click="toggleSidebar"
    >
      <PanelLeft class="size-4" />
    </button>

    <router-link
      to="/"
      class="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-accent"
    >
      <img :src="brandLogo" alt="logo" class="size-5 rounded-md object-cover" />
      <span class="truncate text-sm font-semibold">{{ brandName }}</span>
      <span class="hidden rounded border border-border px-1 text-[10px] leading-4 text-muted-foreground sm:inline">
        v{{ system.version }}
      </span>
    </router-link>

    <TopNavLinks :links="siteLinks" class="ml-2 hidden text-xs xl:flex" />

    <AppDropdown width="190px">
      <template #trigger="{ open }">
        <button
          class="ml-1 hidden h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:flex xl:hidden"
        >
          站点 <ChevronDown class="size-3.5 transition-transform" :class="open && 'rotate-180'" />
        </button>
      </template>
      <template #content>
        <template v-for="link in siteLinks" :key="link.title">
          <a
            v-if="link.external"
            :href="link.href"
            target="_blank"
            rel="noopener noreferrer"
            class="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm hover:bg-accent"
          >
            {{ link.title }} <ExternalLink class="size-3.5 text-muted-foreground" />
          </a>
          <router-link
            v-else
            :to="link.to ?? '/'"
            class="block rounded-lg px-2.5 py-2 text-sm hover:bg-accent"
          >
            {{ link.title }}
          </router-link>
        </template>
      </template>
    </AppDropdown>

    <div class="ms-auto flex shrink-0 items-center gap-0.5 sm:gap-1">

      <button
        class="hidden h-8 items-center gap-2 rounded-lg border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:flex"
        @click="paletteOpen = true"
      >
        <Search class="size-3.5" />
        <span>搜索</span>
        <kbd class="rounded border border-border px-1 text-[10px]">⌘K</kbd>
      </button>

      <AppDropdown width="300px">
        <template #trigger="{ open }">
          <button
            class="relative flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="通知"
            @click="loadNotices"
          >
            <Bell class="size-4" />
            <span
              v-if="notices.length"
              class="absolute top-1 right-1 size-1.5 rounded-full bg-primary"
            />
          </button>
        </template>
        <template #content>
          <div class="px-2 py-1.5 text-xs font-medium text-muted-foreground">站点公告</div>
          <div v-if="notices.length" class="max-h-64 overflow-y-auto">
            <div v-for="(notice, index) in notices" :key="notice.id ?? index" class="rounded-lg px-2.5 py-2 hover:bg-accent">
              <p class="text-sm font-medium">{{ notice.title || '站点公告' }}</p>
              <p class="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                {{ notice.content?.replace(/<[^>]+>/g, '') }}
              </p>
            </div>
          </div>
          <div v-else class="px-3 py-6 text-center text-xs text-muted-foreground">暂无公告</div>
        </template>
      </AppDropdown>

      <button
        class="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        :aria-label="ui.isDark ? '切换到浅色模式' : '切换到深色模式'"
        @click="ui.toggleTheme()"
      >
        <Sun v-if="ui.isDark" class="size-4" />
        <Moon v-else class="size-4" />
      </button>

      <AppDropdown width="240px">
        <template #trigger="{ open }">
          <button class="flex h-8 items-center gap-1.5 rounded-lg px-1 transition-colors hover:bg-accent">
            <span
              class="flex size-7 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
            >
              {{ auth.initials }}
            </span>
            <ChevronDown class="hidden size-3.5 text-muted-foreground sm:block" :class="open && 'rotate-180'" />
          </button>
        </template>
        <template #content>
          <div class="border-b border-border px-2.5 pt-1 pb-2">
            <p class="truncate text-sm font-medium">{{ auth.displayName }}</p>
            <p class="mt-0.5 text-xs text-muted-foreground">
              {{ auth.isAdmin ? '管理员' : '普通用户' }} · {{ auth.user?.group || 'default' }}
            </p>
            <p class="mt-1 text-xs text-muted-foreground">
              余额 {{ formatQuota(auth.user?.quota) }}
            </p>
          </div>
          <button class="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-accent" @click="go('/profile')">
            <UserRound class="size-4 text-muted-foreground" /> 个人资料
          </button>
          <button class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-accent" @click="go('/wallet')">
            <Wallet class="size-4 text-muted-foreground" /> 我的钱包
          </button>
          <button class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive hover:bg-accent" @click="signOut">
            <LogOut class="size-4" /> 退出登录
          </button>
        </template>
      </AppDropdown>
    </div>

    <CommandPalette v-model="paletteOpen" />
  </header>
</template>
