<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Loader2, MessageCircleWarning } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { fetchActiveChatKey } from '@/lib/active-chat-key'
import { chatLinkRequiresApiKey, parseChatConfig, resolveChatUrl } from '@/lib/chat-links'
import { toastFromError } from '@/lib/toast'
import { useSystemStore } from '@/stores/system'

const route = useRoute()
const router = useRouter()
const system = useSystemStore()

const activeKey = ref('')
const loadingKey = ref(false)
const keyError = ref('')

function storedChats(): unknown {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.localStorage.getItem('status')
    if (!raw) return undefined
    const parsed = JSON.parse(raw)
    return parsed?.chats ?? parsed?.Chats
  } catch {
    return undefined
  }
}

const chatPresets = computed(() => {
  const status = system.status as unknown as Record<string, unknown> | null
  return parseChatConfig((status?.Chats ?? status?.chats ?? storedChats()) as never)
})

const serverAddress = computed(() => {
  const status = system.status as unknown as Record<string, unknown> | null
  const configured = status?.server_address ?? status?.serverAddress
  if (typeof configured === 'string' && configured.trim()) return configured
  return typeof window === 'undefined' ? '' : window.location.origin
})

const presetIndex = computed(() => Number(route.params.chatId))
const preset = computed(() => {
  if (!Number.isInteger(presetIndex.value)) return undefined
  return chatPresets.value[presetIndex.value]
})

const isWebLink = computed(() => preset.value?.type === 'web')
const requiresActiveKey = computed(() =>
  preset.value && isWebLink.value ? chatLinkRequiresApiKey(preset.value.url) : false
)

const iframeSrc = computed(() => {
  if (!preset.value || !isWebLink.value) return ''
  if (requiresActiveKey.value && !activeKey.value) return ''
  return resolveChatUrl(
    preset.value.url,
    requiresActiveKey.value ? activeKey.value : undefined,
    serverAddress.value
  )
})

async function loadActiveKey() {
  if (!requiresActiveKey.value) {
    activeKey.value = ''
    keyError.value = ''
    return
  }
  loadingKey.value = true
  keyError.value = ''
  try {
    activeKey.value = await fetchActiveChatKey()
  } catch (error) {
    activeKey.value = ''
    keyError.value = ''
    toastFromError(error, '准备聊天链接失败')
  } finally {
    loadingKey.value = false
  }
}

watch([() => preset.value?.id, requiresActiveKey], () => {
  void loadActiveKey()
})

onMounted(async () => {
  if (!Number.isInteger(presetIndex.value)) {
    await router.replace('/dashboard')
    return
  }
  await system.load()
  await loadActiveKey()
})
</script>

<template>
  <div class="flex h-full w-full flex-col bg-background">
    <div v-if="!preset" class="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <MessageCircleWarning class="size-12 text-muted-foreground" />
      <div class="space-y-1">
        <h2 class="text-lg font-semibold">聊天预设不存在</h2>
        <p class="text-sm text-muted-foreground">请求的聊天预设不存在或已被移除。</p>
      </div>
      <AppButton variant="outline" @click="router.push('/dashboard')">
        <ArrowLeft class="size-3.5" /> 返回概览
      </AppButton>
    </div>

    <div v-else-if="!isWebLink" class="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <MessageCircleWarning class="size-12 text-muted-foreground" />
      <div class="space-y-1">
        <h2 class="text-lg font-semibold">请使用侧栏快捷入口</h2>
        <p class="max-w-md text-sm text-muted-foreground">
          {{ preset.name }} 会在外部客户端中打开，请从侧栏或 API 密钥操作里启动配置的应用。
        </p>
      </div>
      <AppButton variant="outline" @click="router.push('/dashboard')">
        <ArrowLeft class="size-3.5" /> 返回概览
      </AppButton>
    </div>

    <div v-else-if="loadingKey" class="flex h-full flex-col items-center justify-center gap-4">
      <Loader2 class="size-8 animate-spin text-muted-foreground" />
      <p class="text-sm text-muted-foreground">正在准备聊天链接…</p>
    </div>

    <div v-else-if="requiresActiveKey && !iframeSrc" class="flex h-full items-center justify-center p-6">
      <div class="card-surface max-w-xl p-5">
        <h2 class="text-base font-semibold">无法打开聊天</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          {{ keyError || '无法生成聊天链接，请检查是否已创建并启用 API 密钥。' }}
        </p>
        <div class="mt-4 flex gap-2">
          <AppButton variant="outline" @click="router.push('/keys')">管理 API 密钥</AppButton>
          <AppButton variant="ghost" @click="loadActiveKey">重试</AppButton>
        </div>
      </div>
    </div>

    <iframe
      v-else
      :src="iframeSrc"
      :key="iframeSrc"
      class="h-full w-full border-0"
      allow="camera; microphone"
      :title="`聊天预设：${preset.name}`"
    />
  </div>
</template>
