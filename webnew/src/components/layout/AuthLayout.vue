<script setup lang="ts">
import { BRAND } from '@/lib/brand'
</script>

<template>
  <div class="relative flex min-h-svh flex-col bg-background">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-primary/10 to-transparent"
      aria-hidden="true"
    />
    <router-link to="/" class="absolute top-5 left-5 z-10 flex items-center gap-2 sm:top-7 sm:left-8">
      <img src="/logo.svg" :alt="BRAND.name" class="size-8 rounded-lg" />
      <span class="text-lg font-semibold tracking-tight">{{ BRAND.name }}</span>
    </router-link>

    <div class="flex flex-1 items-center justify-center px-4 pt-20 pb-10 sm:pt-0">
      <div class="w-full max-w-[440px]">
        <slot />
      </div>
    </div>

    <p class="pb-6 text-center text-[11px] text-muted-foreground">
      {{ BRAND.copyright }}
    </p>
  </div>
</template>
