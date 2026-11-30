<script setup lang="ts">
import { Home, SearchX } from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
</script>

<template>
  <PublicLayout>
    <div class="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <div class="flex size-14 items-center justify-center rounded-2xl bg-muted">
        <SearchX class="size-7 text-muted-foreground" />
      </div>
      <p class="mt-6 text-4xl font-semibold tracking-tight">404</p>
      <p class="mt-2 text-sm text-muted-foreground">你访问的页面不存在，或者已经被移动。</p>
      <router-link
        to="/"
        class="mt-6 inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground"
      >
        <Home class="size-4" /> 返回首页
      </router-link>
    </div>
  </PublicLayout>
</template>
