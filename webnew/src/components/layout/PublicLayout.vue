<script setup lang="ts">
import PublicHeader from './PublicHeader.vue'
import SiteFooter from './SiteFooter.vue'

defineProps({ footer: { type: Boolean, default: true } })
</script>

<template>
  <div class="flex min-h-svh flex-col bg-background">
    <PublicHeader />
    <main class="flex-1">
      <slot />
    </main>
    <SiteFooter v-if="footer" />
  </div>
</template>
