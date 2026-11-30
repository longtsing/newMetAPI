<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  width: { type: String, default: '540px' },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

function close() {
  emits('update:modelValue', false)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

watch(
  () => props.modelValue,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  document.body.style.overflow = ''
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="opacity-0"
    >
      <div v-if="modelValue" class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" @click.self="close">
        <Transition
          appear
          enter-active-class="transition duration-250 ease-out"
          enter-from-class="translate-x-full opacity-70"
          leave-active-class="transition duration-150 ease-in"
          leave-to-class="translate-x-full"
        >
          <aside
            class="absolute top-0 right-0 flex h-full w-full flex-col border-l border-border bg-background shadow-2xl"
            :style="{ maxWidth: width }"
            role="dialog"
            aria-modal="true"
          >
            <header class="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div class="min-w-0">
                <h2 class="text-base font-semibold">{{ title }}</h2>
                <p v-if="description" class="mt-1 text-xs text-muted-foreground">{{ description }}</p>
              </div>
              <button
                class="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                aria-label="关闭"
                @click="close"
              >
                <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </header>
            <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <slot />
            </div>
            <footer v-if="$slots.footer" class="flex justify-end gap-2 border-t border-border px-5 py-3">
              <slot name="footer" />
            </footer>
          </aside>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>
