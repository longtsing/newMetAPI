<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { getFreshAccessToken } from '@/lib/api'
import { cn } from '@/lib/utils'
import { pluginIconUrl } from './plugin-icon'

const props = withDefaults(
  defineProps<{
    pluginKey: string
    name?: string
    icon?: string
    hasIcon?: boolean
    /** 直接图片源（例如市场索引里下载的 data URI）。 */
    iconSrc?: string
    size?: number
    version?: string
  }>(),
  { size: 20 }
)

const gatewaySrc = ref<string | null>(null)
const failedSrc = ref<string | null>(null)
let objectUrl: string | null = null
let loadSeq = 0

function release() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl)
    objectUrl = null
  }
}

async function loadGatewayIcon() {
  const seq = ++loadSeq
  gatewaySrc.value = null
  try {
    const token = await getFreshAccessToken()
    const response = await fetch(pluginIconUrl(props.pluginKey, props.version), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
      cache: 'no-cache',
    })
    if (!response.ok || seq !== loadSeq) return
    const blob = await response.blob()
    if (!blob.type.startsWith('image/') || seq !== loadSeq) return
    release()
    objectUrl = URL.createObjectURL(blob)
    gatewaySrc.value = objectUrl
  } catch {
    // 图标是展示增强，加载失败时回退到文字头像。
  }
}

watch(
  () => [props.pluginKey, props.hasIcon, props.version],
  ([, hasIcon]) => {
    if (hasIcon) void loadGatewayIcon()
    else {
      loadSeq += 1
      release()
      gatewaySrc.value = null
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  loadSeq += 1
  release()
})

const PALETTE = [
  'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100',
  'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100',
  'bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100',
  'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-100',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-100',
  'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100',
]

function avatarClass(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return PALETTE[Math.abs(hash) % PALETTE.length]!
}

const src = computed(() => {
  const direct = props.iconSrc ?? gatewaySrc.value
  if (direct && direct === failedSrc.value) return null
  return direct ?? null
})

const label = computed(() => {
  const icon = props.icon?.trim()
  if (icon && icon !== 'text' && !icon.startsWith('data:') && !icon.includes('://')) {
    const explicit = icon.startsWith('text:') ? icon.slice(5).trim() : ''
    if (explicit) return explicit.slice(0, 4)
  }
  const source = props.name?.trim() || props.pluginKey.trim()
  return [...source].slice(0, 2).join('').toUpperCase()
})

const seed = computed(() => props.pluginKey || props.name || '')
</script>

<template>
  <span
    v-if="src"
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/40"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <img
      :src="src"
      alt=""
      :width="size"
      :height="size"
      draggable="false"
      class="size-full object-contain"
      @error="failedSrc = src"
    />
  </span>
  <span
    v-else
    :class="cn('inline-flex shrink-0 items-center justify-center rounded-md font-semibold select-none', avatarClass(seed))"
    :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.max(8, Math.floor(size * 0.42))}px` }"
    aria-hidden="true"
  >
    {{ label || '?' }}
  </span>
</template>
