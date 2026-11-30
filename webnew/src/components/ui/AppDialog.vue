<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

import AppButton from './AppButton.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  size: { type: String, default: 'md' },
  /** 安全验证等需要覆盖在其他对话框之上的场景。 */
  elevated: { type: Boolean, default: false },
})

const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const widthClass = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[
  props.size as 'sm' | 'md' | 'lg'
] ?? 'max-w-xl'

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
      <div
        v-if="modelValue"
        class="fixed inset-0 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[8vh] backdrop-blur-[2px] sm:p-6"
        :class="elevated ? 'z-[60]' : 'z-50'"
        @click.self="close"
      >
        <div
          class="card-surface w-full overflow-hidden shadow-2xl"
          :class="widthClass"
          role="dialog"
          aria-modal="true"
        >
          <div class="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div class="min-w-0">
              <h2 class="text-base font-semibold">{{ title }}</h2>
              <p v-if="description" class="mt-1 text-xs text-muted-foreground">
                {{ description }}
              </p>
            </div>
            <AppButton variant="ghost" size="icon" aria-label="关闭" @click="close">
              <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </AppButton>
          </div>
          <div class="max-h-[62vh] overflow-y-auto px-5 py-4">
            <slot />
          </div>
          <div v-if="$slots.footer" class="flex justify-end gap-2 border-t border-border px-5 py-3">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
