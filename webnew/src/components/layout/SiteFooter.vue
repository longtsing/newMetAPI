<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { ExternalLink } from 'lucide-vue-next'

import { BRAND } from '@/lib/brand'
import { resolveTopNavLinks } from '@/lib/top-nav'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

const year = new Date().getFullYear()
const auth = useAuthStore()
const system = useSystemStore()

onMounted(() => {
  void system.load()
})

const links = computed(() => resolveTopNavLinks(system.status, auth.isSignedIn))
</script>

<template>
  <footer class="border-t border-border/70 bg-background">
    <div class="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
      <div class="flex items-start gap-3">
        <img :src="system.logo" :alt="BRAND.name" class="size-9 rounded-[11px]" />
        <div>
          <p class="text-sm font-semibold">{{ system.systemName }}</p>
          <p class="mt-0.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
            {{ BRAND.description }}
          </p>
        </div>
      </div>
      <div class="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <template v-for="link in links" :key="link.title">
          <a
            v-if="link.external"
            :href="link.href"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-0.5 transition-colors hover:text-foreground"
          >
            {{ link.title }}
            <ExternalLink class="size-3" />
          </a>
          <router-link v-else :to="link.to ?? '/'" class="transition-colors hover:text-foreground">
            {{ link.title }}
          </router-link>
        </template>
      </div>
    </div>
    <div class="border-t border-border/60">
      <div class="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>© {{ year }} {{ BRAND.name }}　保留所有权利。</p>
        <p>由 {{ BRAND.teamFullName }} 设计与维护</p>
      </div>
    </div>
  </footer>
</template>
