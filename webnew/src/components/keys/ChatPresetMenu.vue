<script setup lang="ts">
import { ref } from 'vue'
import { ChevronRight, ExternalLink, Loader2, MessageCircle } from 'lucide-vue-next'

import type { ChatPreset } from '@/lib/chat-links'

const props = defineProps<{
  presets: ChatPreset[]
  launchingId: string | null
}>()

const emit = defineEmits<{
  (event: 'open', preset: ChatPreset): void
}>()

const expanded = ref(false)
</script>

<template>
  <div
    v-if="presets.length"
    class="relative"
    @mouseenter="expanded = true"
    @mouseleave="expanded = false"
  >
    <button type="button" class="menu-item" @click.stop="expanded = true">
      <MessageCircle class="size-3.5" />
      <span>Chat</span>
      <ChevronRight
        class="ml-auto size-3.5 transition-transform"
        :class="expanded && 'rotate-90'"
      />
    </button>
    <div
      v-if="expanded"
      class="ml-3 max-h-52 overflow-y-auto border-l border-border pl-1"
    >
      <button
        v-for="preset in presets"
        :key="preset.id"
        type="button"
        class="menu-item"
        :title="preset.url"
        @click="emit('open', preset)"
      >
        <Loader2 v-if="launchingId === preset.id" class="size-3.5 animate-spin" />
        <ExternalLink v-else-if="preset.type !== 'web'" class="size-3.5" />
        <MessageCircle v-else class="size-3.5" />
        <span class="truncate">{{ preset.name }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.menu-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.4rem 0.55rem;
  font-size: 0.75rem;
  text-align: left;
  color: var(--muted-foreground);
  transition: background-color 0.15s, color 0.15s;
}
.menu-item:hover {
  background: var(--accent);
  color: var(--accent-foreground);
}
</style>
