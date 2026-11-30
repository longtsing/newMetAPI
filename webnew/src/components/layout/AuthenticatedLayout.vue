<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { NAV_GROUPS, navItemVisible } from '@/config/navigation'
import { BRAND } from '@/lib/brand'
import { isNavItemEnabled, parseSidebarConfig } from '@/lib/sidebar-config'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'
import { useUiStore } from '@/stores/ui'

import AppHeader from './AppHeader.vue'
import AppSidebar from './AppSidebar.vue'

const auth = useAuthStore()
const system = useSystemStore()
const ui = useUiStore()
const router = useRouter()
const route = useRoute()

const immersive = computed(() => route.meta.immersive === true)

const brandName = computed(() => system.systemName || BRAND.name)
const brandLogo = computed(() => system.logo)

const sidebarConfig = computed(() => parseSidebarConfig(auth.user?.sidebar_modules))
const mobileGroups = computed(() =>
  NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        navItemVisible(item, auth.isAdmin, auth.isRoot) &&
        isNavItemEnabled(sidebarConfig.value, group.id, item)
    ),
  })).filter((group) => group.items.length)
)

function go(url?: string) {
  if (!url) return
  router.push(url)
  ui.setMobileNav(false)
}
</script>

<template>
  <div class="flex h-svh flex-col bg-background">
    <AppHeader />

    <div class="flex min-h-0 flex-1">
      <AppSidebar />

      <!-- 移动端抽屉导航 -->
      <Teleport to="body">
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0"
          leave-active-class="transition duration-150 ease-in"
          leave-to-class="opacity-0"
        >
          <div
            v-if="ui.mobileNavOpen"
            class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] md:hidden"
            @click.self="ui.setMobileNav(false)"
          >
            <aside class="h-full w-64 border-r border-border bg-sidebar p-3">
              <div class="mb-4 flex items-center gap-2 px-1">
                <img :src="brandLogo" alt="logo" class="size-7 rounded-lg" />
                <div>
                  <p class="text-sm font-semibold">{{ brandName }}</p>
                  <p class="text-[11px] text-muted-foreground">{{ BRAND.team }}</p>
                </div>
              </div>
              <div class="space-y-4">
                <div v-for="group in mobileGroups" :key="group.id">
                  <p class="px-2 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                    {{ group.title }}
                  </p>
                  <button
                    v-for="item in group.items"
                    :key="item.url"
                    :class="
                      cn(
                        'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-sm',
                        'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
                      )
                    "
                    @click="go(item.url)"
                  >
                    <component :is="item.icon" class="size-4" />
                    {{ item.title }}
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </Transition>
      </Teleport>

      <main
        class="min-w-0 flex-1"
        :class="immersive ? 'overflow-hidden' : 'flex flex-col overflow-hidden'"
      >
        <div
          v-if="!immersive"
          class="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-3 sm:px-4 sm:pt-5 sm:pb-4"
        >
          <router-view v-slot="{ Component }">
            <Transition
              mode="out-in"
              enter-active-class="transition duration-200 ease-out"
              enter-from-class="translate-y-1 opacity-0"
              leave-active-class="transition duration-150 ease-in"
              leave-to-class="opacity-0"
            >
              <component :is="Component" :key="route.fullPath" />
            </Transition>
          </router-view>
        </div>
        <router-view v-else />
      </main>
    </div>
  </div>
</template>
