<script setup lang="ts">
import { useRoute } from 'vue-router'
import { ExternalLink } from 'lucide-vue-next'

import type { TopNavLink } from '@/lib/top-nav'

defineProps<{
  links: TopNavLink[]
}>()

const route = useRoute()

function isActive(link: TopNavLink) {
  const target = typeof link.to === 'string' ? link.to : link.to?.path
  if (!target) return false
  return target === '/' ? route.path === '/' : route.path.startsWith(target)
}
</script>

<template>
  <nav class="flex items-center gap-0.5 text-sm text-muted-foreground">
    <template v-for="link in links" :key="link.title">
      <a
        v-if="link.external"
        :href="link.href"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 transition-colors hover:bg-accent hover:text-foreground"
      >
        {{ link.title }}
        <ExternalLink class="size-3" />
      </a>
      <router-link
        v-else
        :to="link.to ?? '/'"
        class="inline-flex h-9 items-center rounded-lg px-2.5 transition-colors hover:bg-accent hover:text-foreground"
        :class="isActive(link) ? 'bg-accent/70 text-foreground' : ''"
      >
        {{ link.title }}
      </router-link>
    </template>
  </nav>
</template>
