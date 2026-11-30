<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import { cn } from '@/lib/utils'

const props = defineProps({
  align: { type: String, default: 'right' },
  width: { type: String, default: '220px' },
})

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const position = ref({ top: '0px', left: '0px' })

function updatePosition() {
  if (!trigger.value) return
  const rect = trigger.value.getBoundingClientRect()
  const menuWidth = Number.parseInt(props.width, 10) || 220
  const estimatedHeight = 280
  const top = rect.bottom + 6 + estimatedHeight > window.innerHeight && rect.top > estimatedHeight
    ? rect.top - estimatedHeight - 6
    : rect.bottom + 6
  const left = props.align === 'right' ? rect.right - menuWidth : rect.left
  position.value = {
    top: `${Math.max(8, top)}px`,
    left: `${Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8))}px`,
  }
}

function toggle() {
  if (!open.value) updatePosition()
  open.value = !open.value
}

function onDocumentClick(event: MouseEvent) {
  if (!root.value) return
  if (!root.value.contains(event.target as Node)) open.value = false
}

function onScroll() {
  if (open.value) updatePosition()
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', onScroll)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', onScroll)
})
</script>

<template>
  <div ref="root" class="relative">
    <div ref="trigger" @click.stop="toggle">
      <slot name="trigger" :open="open" />
    </div>
    <Teleport to="body">
      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="opacity-0 -translate-y-1"
        leave-active-class="transition duration-100 ease-in"
        leave-to-class="opacity-0 -translate-y-1"
      >
        <div
          v-if="open"
          class="card-surface fixed z-[70] overflow-hidden p-1 shadow-lg"
          :class="cn(align === 'right' ? 'text-left' : 'text-left')"
          :style="{ ...position, width }"
          @click="open = false"
        >
          <slot name="content" />
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
