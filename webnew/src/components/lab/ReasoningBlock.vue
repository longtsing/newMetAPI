<script setup lang="ts">
/**
 * 思考内容折叠块：标题显示已用秒数，流式结束后自动收起，
 * 用户手动展开后不再自动干预；正文以次级文字颜色呈现。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Brain, ChevronDown } from 'lucide-vue-next'

import { thinkingSeconds } from '@/lib/chat-reasoning'
import { renderMarkdown } from '@/lib/rich-content'

const props = defineProps<{
  content: string
  streaming?: boolean
  durationMs?: number
}>()

const open = ref(true)
const userToggled = ref(false)
const html = computed(() => renderMarkdown(props.content))
const label = computed(() =>
  props.streaming
    ? '思考中...'
    : `思考了 ${thinkingSeconds(props.durationMs ?? 0)} 秒`,
)

let autoCloseTimer: ReturnType<typeof setTimeout> | null = null

function clearAutoClose() {
  if (autoCloseTimer) {
    clearTimeout(autoCloseTimer)
    autoCloseTimer = null
  }
}

function scheduleAutoClose() {
  clearAutoClose()
  if (props.streaming || userToggled.value) return
  autoCloseTimer = setTimeout(() => {
    open.value = false
    autoCloseTimer = null
  }, 1000)
}

watch(
  () => props.streaming,
  (streaming, wasStreaming) => {
    if (streaming) {
      clearAutoClose()
      open.value = true
      return
    }
    if (wasStreaming) scheduleAutoClose()
  },
)

onMounted(scheduleAutoClose)
onBeforeUnmount(clearAutoClose)

function toggle() {
  userToggled.value = true
  clearAutoClose()
  open.value = !open.value
}
</script>

<template>
  <div class="not-prose mb-3">
    <button
      type="button"
      class="text-muted-foreground hover:text-foreground inline-grid w-fit max-w-full grid-cols-[0.875rem_minmax(0,auto)_0.875rem] items-center gap-1.5 text-sm leading-none transition-colors"
      :aria-expanded="open"
      @click="toggle"
    >
      <span class="grid size-3.5 place-items-center">
        <Brain class="size-3.5" />
      </span>
      <span class="min-w-0 truncate leading-none">
        <span v-if="streaming" class="animate-pulse">{{ label }}</span>
        <span v-else>{{ label }}</span>
      </span>
      <span class="grid size-3.5 place-items-center">
        <ChevronDown
          class="size-3.5 transition-transform duration-200 ease-out"
          :class="open ? 'rotate-180' : 'rotate-0'"
        />
      </span>
    </button>

    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-1 opacity-0"
      leave-active-class="transition duration-200 ease-out"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <div
        v-if="open"
        class="rich-content reasoning-content border-border/70 text-muted-foreground mt-2 ml-1.5 border-l pl-3 text-sm leading-5"
        v-html="html"
      />
    </Transition>
  </div>
</template>

<style scoped>
.reasoning-content :deep(p) {
  margin-top: 0.375rem;
  margin-bottom: 0.375rem;
  line-height: 1.25rem;
}
.reasoning-content :deep(> :first-child) {
  margin-top: 0;
}
.reasoning-content :deep(> :last-child) {
  margin-bottom: 0;
}
</style>
