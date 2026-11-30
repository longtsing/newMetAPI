<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { NAV_GROUPS, navItemActive, navItemVisible, type NavItem } from '@/config/navigation'
import { isNavItemEnabled, parseSidebarConfig } from '@/lib/sidebar-config'
import { cn } from '@/lib/utils'
import { BRAND } from '@/lib/brand'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const ui = useUiStore()

const collapsed = computed(() => ui.sidebarCollapsed)

const sidebarConfig = computed(() => parseSidebarConfig(auth.user?.sidebar_modules))
const groups = computed(() =>
  NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        navItemVisible(item, auth.isAdmin, auth.isRoot) &&
        isNavItemEnabled(sidebarConfig.value, group.id, item)
    ),
  })).filter((group) => group.items.length > 0)
)

function isActive(item: NavItem) {
  return navItemActive(item, route.path)
}

function navigate(url?: string) {
  if (!url) return
  router.push(url)
  ui.setMobileNav(false)
}

</script>

<template>
  <aside
    class="hidden shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex md:flex-col"
    :style="{ width: collapsed ? '2.75rem' : '13rem' }"
  >
    <nav class="flex-1 overflow-y-auto px-2 py-3">
        <div v-for="group in groups" :key="group.id" class="mb-4 last:mb-0">
          <p
            v-if="!collapsed"
            class="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
          >
            {{ group.title }}
          </p>
          <div v-else class="mx-2 mb-2 border-t border-sidebar-border first:hidden" />

          <template v-for="item in group.items" :key="item.url ?? item.title">
            <button
              :title="collapsed ? item.title : undefined"
              :class="
                cn(
                  'mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                  isActive(item)
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                  collapsed && 'justify-center px-0'
                )
              "
              @click="navigate(item.url)"
            >
              <component :is="item.icon" class="size-4 shrink-0" />
              <span v-if="!collapsed" class="truncate">{{ item.title }}</span>
            </button>
          </template>
        </div>
      </nav>

      <div v-if="!collapsed" class="border-t border-sidebar-border px-3 py-3">
        <p class="text-[11px] leading-relaxed text-muted-foreground">{{ BRAND.name }}</p>
        <p class="mt-0.5 text-[11px] text-muted-foreground/70">统一模型接入控制台</p>
      </div>
  </aside>
</template>
