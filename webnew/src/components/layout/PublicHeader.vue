<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ExternalLink, Menu, Moon, Sun, X } from 'lucide-vue-next'

import { BRAND } from '@/lib/brand'
import { resolveTopNavLinks } from '@/lib/top-nav'
import TopNavLinks from './TopNavLinks.vue'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const auth = useAuthStore()
const system = useSystemStore()
const route = useRoute()
const menuOpen = ref(false)

onMounted(() => {
  void system.load()
})

const links = computed(() => resolveTopNavLinks(system.status, auth.isSignedIn))

function isActive(link: (typeof links.value)[number]) {
  const target = typeof link.to === 'string' ? link.to : link.to?.path
  if (!target) return false
  return target === '/' ? route.path === '/' : route.path.startsWith(target)
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
    <div class="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
      <router-link to="/" class="flex items-center gap-2">
        <img :src="system.logo" :alt="BRAND.name" class="size-8 rounded-[10px]" />
        <span class="text-sm font-semibold">{{ system.systemName }}</span>
        <span class="hidden text-[11px] text-muted-foreground sm:inline">模型接入控制台</span>
      </router-link>

      <TopNavLinks :links="links" class="ml-4 hidden md:flex" />

      <div class="ml-auto flex items-center gap-1.5">
        <button
          class="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :aria-label="ui.isDark ? '浅色模式' : '深色模式'"
          @click="ui.toggleTheme()"
        >
          <Sun v-if="ui.isDark" class="size-4" />
          <Moon v-else class="size-4" />
        </button>

        <router-link
          v-if="auth.isSignedIn"
          to="/dashboard"
          class="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          进入控制台
        </router-link>
        <template v-else>
          <router-link to="/sign-in" class="hidden h-8 items-center px-2 text-xs text-muted-foreground sm:inline-flex hover:text-foreground">
            登录
          </router-link>
          <router-link
            v-if="system.registerEnabled"
            to="/sign-up"
            class="hidden h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:inline-flex"
          >
            免费注册
          </router-link>
        </template>

        <button
          class="flex size-8 items-center justify-center rounded-lg text-muted-foreground md:hidden"
          aria-label="菜单"
          @click="menuOpen = !menuOpen"
        >
          <X v-if="menuOpen" class="size-4" />
          <Menu v-else class="size-4" />
        </button>
      </div>
    </div>

    <div v-if="menuOpen" class="border-t border-border/60 px-4 py-3 md:hidden">
      <div class="flex flex-col gap-1">
        <template v-for="link in links" :key="`mobile-${link.title}`">
          <a
            v-if="link.external"
            :href="link.href"
            target="_blank"
            rel="noopener noreferrer"
            class="flex items-center justify-between rounded-lg px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            @click="menuOpen = false"
          >
            {{ link.title }}
            <ExternalLink class="size-3.5" />
          </a>
          <router-link
            v-else
            :to="link.to ?? '/'"
            class="rounded-lg px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            :class="isActive(link) ? 'bg-accent/70 text-foreground' : ''"
            @click="menuOpen = false"
          >
            {{ link.title }}
          </router-link>
        </template>
        <div class="mt-2 flex gap-2">
          <router-link to="/sign-in" class="flex-1 rounded-lg border border-border px-3 py-2 text-center text-xs" @click="menuOpen = false">
            登录
          </router-link>
          <router-link
            v-if="system.registerEnabled"
            to="/sign-up"
            class="flex-1 rounded-lg bg-primary px-3 py-2 text-center text-xs text-primary-foreground"
            @click="menuOpen = false"
          >
            免费注册
          </router-link>
        </div>
      </div>
    </div>
  </header>
</template>
