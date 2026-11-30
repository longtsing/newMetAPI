<script setup lang="ts">
/** Cloudflare Turnstile 显式渲染组件。 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => unknown
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const props = defineProps<{ siteKey: string }>()
const emit = defineEmits<{
  (event: 'verify', token: string): void
  (event: 'expire'): void
}>()

const host = ref<HTMLElement | null>(null)
let disposed = false

function renderWidget() {
  if (disposed || !host.value || !window.turnstile || !props.siteKey) return
  try {
    window.turnstile.render(host.value, {
      sitekey: props.siteKey,
      callback: (token: string) => emit('verify', token),
      'error-callback': () => emit('expire'),
      'expired-callback': () => emit('expire'),
    })
  } catch {
    // 渲染失败时保持对话框可重试
  }
}

function loadScript() {
  if (window.turnstile) {
    renderWidget()
    return
  }
  const scriptId = 'cf-turnstile'
  let script = document.getElementById(scriptId) as HTMLScriptElement | null
  if (!script) {
    script = document.createElement('script')
    script.id = scriptId
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.defer = true
    document.head.appendChild(script)
  }
  script.addEventListener('load', renderWidget, { once: true })
  script.addEventListener('error', () => emit('expire'), { once: true })
}

onMounted(loadScript)
onBeforeUnmount(() => {
  disposed = true
})
</script>

<template>
  <div ref="host" />
</template>
