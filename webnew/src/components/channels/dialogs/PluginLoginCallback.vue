<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import {
  PLUGIN_LOGIN_BROADCAST_CHANNEL,
  errorMessage,
  submitPluginLoginCallback,
  type PluginLoginStep,
} from '../pluginLogin'

/**
 * 服务商登录成功后的回调页（纯逻辑 + 展示组件）。
 * 需要主代理在路由中接入：/plugin-login/callback/:pluginKey -> 本组件。
 */
const props = defineProps<{
  pluginKey: string
}>()

const status = ref<'pending' | 'received' | 'failed'>('pending')
const message = ref('')
const step = ref<PluginLoginStep | null>(null)
const sent = ref(false)

function tellLoginDialog(payload: unknown) {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(PLUGIN_LOGIN_BROADCAST_CHANNEL)
  channel.postMessage(payload)
  // 给浏览器一点时间投递消息后再关闭。
  window.setTimeout(() => channel.close(), 200)
}

function closeWindow() {
  window.close()
}

onMounted(async () => {
  if (sent.value) return
  sent.value = true
  const params = Object.fromEntries(
    new URLSearchParams(window.location.search).entries()
  )
  // 授权码不留在地址栏和会话历史中。
  window.history.replaceState(
    window.history.state,
    '',
    window.location.pathname
  )
  try {
    const res = await submitPluginLoginCallback(props.pluginKey, params)
    step.value = res.data.step
    status.value = 'received'
    tellLoginDialog({ channel_id: res.data.channel_id, step: res.data.step })
  } catch (error) {
    status.value = 'failed'
    message.value = errorMessage(error) || '登录回调处理失败'
    if (params.state) {
      tellLoginDialog({ state: params.state, error: message.value })
    }
  }
})
</script>

<template>
  <div class="flex min-h-[60vh] items-start justify-center px-3 py-10">
    <div class="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm">
      <h1 class="text-lg font-semibold">插件登录 · {{ pluginKey }}</h1>

      <template v-if="status === 'pending'">
        <p class="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 class="size-4 animate-spin" /> 正在完成登录…
        </p>
      </template>

      <template v-else-if="status === 'failed'">
        <div class="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle class="mt-0.5 size-4 shrink-0" />
          <span>{{ message }}</span>
        </div>
        <p class="text-sm text-muted-foreground">请关闭此标签页，然后在登录对话框中重试。</p>
      </template>

      <template v-else>
        <div class="flex items-start gap-2">
          <CheckCircle2 class="mt-0.5 size-5 text-success" />
          <div>
            <p class="font-medium">
              {{ step?.type === 'done' ? '登录成功' : '登录已提交' }}
            </p>
            <p class="text-sm text-muted-foreground">可关闭此标签页，回到登录对话框继续。</p>
          </div>
        </div>
      </template>

      <AppButton variant="outline" size="sm" @click="closeWindow">关闭此页面</AppButton>
    </div>
  </div>
</template>
