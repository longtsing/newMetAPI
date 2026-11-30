<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { KeyRound, LogIn, RefreshCw, UserPlus } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import { toastFromError } from '@/lib/toast'
import {
  getPluginCredentials,
  type PluginCredentialSummary,
} from '../pluginLogin'

/**
 * 自带登录的任务插件用它替代手工密钥输入。登录作用于已保存的渠道，
 * 因此新建渠道时只提示先保存。
 */
const props = defineProps<{
  channelId: number | null
  multiKey: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'login', keyIndex: number | null, add?: boolean): void
}>()

const items = ref<PluginCredentialSummary[]>([])
const loading = ref(false)
const loadingError = ref('')

const loggedIn = computed(() => items.value.length > 0)
const canSwitch = computed(() => loggedIn.value && !props.multiKey)

async function load() {
  if (props.channelId == null) {
    items.value = []
    return
  }
  loading.value = true
  loadingError.value = ''
  try {
    const res = await getPluginCredentials(props.channelId)
    items.value = res.data?.items ?? []
  } catch (error) {
    loadingError.value = '加载凭证失败'
    toastFromError(error, '加载凭证失败')
  } finally {
    loading.value = false
  }
}

watch(() => props.channelId, () => void load(), { immediate: true })

defineExpose({ refresh: load })

function credentialLabel(item: PluginCredentialSummary): string {
  return item.label || item.account_id || '未命名账号'
}

function expiryText(item: PluginCredentialSummary): string {
  return item.expires_at
    ? `过期：${new Date(item.expires_at * 1000).toLocaleString()}`
    : ''
}
</script>

<template>
  <div class="space-y-2 rounded-lg border border-border p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs font-medium">插件凭证</p>
      <div class="flex flex-wrap items-center gap-1.5">
        <AppButton size="sm" variant="ghost" :loading="loading" @click="load">
          <RefreshCw class="size-3.5" /> 刷新
        </AppButton>
        <AppButton
          v-if="multiKey"
          size="sm"
          variant="outline"
          :disabled="disabled"
          @click="emit('login', null, false)"
        >
          <UserPlus class="size-3.5" /> 管理密钥
        </AppButton>
        <AppButton
          v-if="canSwitch"
          size="sm"
          variant="outline"
          :disabled="disabled"
          @click="emit('login', null, false)"
        >
          <LogIn class="size-3.5" /> 切换账号
        </AppButton>
        <AppButton
          size="sm"
          :disabled="disabled || loading"
          @click="emit('login', null, canSwitch)"
        >
          <component :is="loggedIn ? UserPlus : LogIn" class="size-3.5" />
          {{ loggedIn ? '添加账号' : '登录' }}
        </AppButton>
      </div>
    </div>

    <p v-if="channelId === null" class="text-xs text-muted-foreground">
      该插件通过账号登录授权。请先保存渠道，再进行登录。
    </p>
    <p v-else-if="loadingError" class="text-xs text-destructive">{{ loadingError }}</p>
    <p v-else-if="loading && !items.length" class="text-xs text-muted-foreground">加载中…</p>
    <p v-else-if="!items.length" class="flex items-center gap-1.5 text-xs text-muted-foreground">
      <KeyRound class="size-3.5" /> 尚未登录，请点击“登录”开始授权。
    </p>

    <div v-else class="space-y-1.5">
      <div
        v-for="item in items"
        :key="item.index"
        class="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5"
      >
        <div class="min-w-0 text-xs">
          <div class="flex items-center gap-1.5">
            <span v-if="multiKey" class="tabular-nums text-muted-foreground">#{{ item.index + 1 }}</span>
            <span class="truncate font-medium">{{ credentialLabel(item) }}</span>
            <AppBadge v-if="item.needs_login" variant="warning" class="text-[10px]">需要重新登录</AppBadge>
          </div>
          <p v-if="expiryText(item)" class="truncate text-[11px] text-muted-foreground">
            {{ expiryText(item) }}
          </p>
        </div>
        <AppButton
          size="sm"
          :variant="item.needs_login ? 'primary' : 'outline'"
          :disabled="disabled"
          @click="emit('login', item.index, false)"
        >
          重新登录
        </AppButton>
      </div>
    </div>
  </div>
</template>
