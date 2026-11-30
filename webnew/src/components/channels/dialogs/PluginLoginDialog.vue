<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertCircle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { copyText } from '@/lib/utils'
import {
  readPluginLoginRedirect,
  resolveLocalizedText,
  usePluginLogin,
  type PluginCredentialSummary,
} from '../pluginLogin'

const props = defineProps<{
  modelValue: boolean
  channelId: number
  keyIndex: number | null
  add?: boolean
  plugin: { key: string; name?: string }
  elevated?: boolean
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'done'): void
}>()

const callbackUrl = ref('')
const fieldValues = ref<Record<string, string>>({})

const login = usePluginLogin({
  channelId: () => props.channelId,
  keyIndex: () => props.keyIndex,
  add: () => props.add ?? false,
  onDone: () => emit('done'),
})

const step = computed(() => (login.state.value.ended ? null : login.state.value.step))
const busy = computed(() => login.state.value.status === 'busy')
const failed = computed(() => login.state.value.status === 'failed')
const ended = computed(() => login.state.value.ended)
const secondsLeft = computed(() => login.secondsLeft.value)
const expired = computed(() => login.expired.value)
const name = computed(() => props.plugin.name || props.plugin.key)

const errorText = computed(() => {
  const error = login.state.value.error
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object') {
    const payload = error as { message?: unknown }
    if (typeof payload.message === 'string') return payload.message
  }
  return '登录失败'
})

watch(
  () => props.modelValue,
  (open) => {
    callbackUrl.value = ''
    fieldValues.value = {}
    if (open) login.restart()
    else login.reset()
  },
  { immediate: true }
)

function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
}

function submitPaste() {
  if (!callbackUrl.value.trim() || busy.value) return
  login.submit({ callback_url: callbackUrl.value.trim() })
}

function submitFields() {
  if (busy.value) return
  login.submit({ fields: { ...fieldValues.value } })
}

function restartLogin() {
  login.restart()
}

function retryLogin() {
  login.retry()
}

function credentialText(credential?: PluginCredentialSummary): string[] {
  if (!credential) return []
  const lines: string[] = []
  const label = credential.label || credential.account_id
  if (label) lines.push(label)
  if (credential.account_id && credential.account_id !== label) {
    lines.push(`账号 ID：${credential.account_id}`)
  }
  if (credential.expires_at) {
    lines.push(`过期时间：${new Date(credential.expires_at * 1000).toLocaleString()}`)
  }
  return lines
}

async function copyCode(code: string) {
  if (await copyText(code)) {
    // 复制成功由浏览器反馈，无需额外提示打断流程。
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="keyIndex === null ? `登录 ${name}` : `重新登录 ${name}`"
    :description="`通过插件提供的登录流程授权凭证，完成后自动回填。`"
    size="lg"
    :elevated="elevated"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <!-- 跳转登录 -->
      <template v-if="step?.type === 'redirect'">
        <p class="text-sm">
          在新标签页中打开服务商页面并完成登录，本窗口会在登录完成后自动更新。
        </p>
        <AppButton variant="outline" size="sm" @click="openExternal(step.url)">
          <ExternalLink class="size-3.5" /> 打开登录页面
        </AppButton>
        <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 class="size-3.5 animate-spin" /> 正在等待登录完成…
        </p>
      </template>

      <!-- 粘贴回调地址 -->
      <template v-else-if="step?.type === 'paste'">
        <ol class="list-decimal space-y-2 pl-5 text-sm">
          <li>
            打开登录页面并完成登录。
            <div class="mt-1">
              <AppButton variant="outline" size="sm" @click="openExternal(step.url)">
                <ExternalLink class="size-3.5" /> 打开登录页面
              </AppButton>
            </div>
          </li>
          <li>登录完成后浏览器可能跳转到一个无法加载的页面，这是正常的。</li>
          <li>复制该页面地址栏中的完整地址，粘贴到下方。</li>
        </ol>
        <p v-if="readPluginLoginRedirect(step.url)" class="text-[11px] text-muted-foreground">
          地址以 <code class="rounded bg-muted px-1">{{ readPluginLoginRedirect(step.url) }}</code> 开头
        </p>
        <p v-if="step.hint" class="text-xs text-muted-foreground">
          {{ resolveLocalizedText(step.hint) }}
        </p>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">登录后的地址</label>
          <AppTextarea v-model="callbackUrl" :rows="3" placeholder="https://…/?code=…&state=…" />
        </div>
        <AppButton variant="primary" size="sm" :loading="busy" :disabled="!callbackUrl.trim()" @click="submitPaste">
          继续
        </AppButton>
      </template>

      <!-- 设备码 -->
      <template v-else-if="step?.type === 'device'">
        <p class="text-sm">打开验证页面并输入以下验证码。</p>
        <div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <span class="break-all font-mono text-2xl font-semibold tracking-widest">{{ step.user_code }}</span>
          <AppButton size="sm" variant="outline" @click="copyCode(step.user_code)">复制</AppButton>
        </div>
        <AppButton variant="outline" size="sm" @click="openExternal(step.verification_uri_complete || step.verification_uri)">
          <ExternalLink class="size-3.5" /> 打开验证页面
        </AppButton>
        <p v-if="secondsLeft !== null" class="text-xs tabular-nums text-muted-foreground">
          验证码 {{ Math.floor(secondsLeft / 60) }}:{{ String(secondsLeft % 60).padStart(2, '0') }} 后过期
        </p>
        <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 class="size-3.5 animate-spin" /> 正在等待你确认…
        </p>
      </template>

      <!-- 等待轮询 -->
      <template v-else-if="step?.type === 'pending'">
        <p class="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Loader2 class="size-3.5 animate-spin" /> 正在等待服务商确认…
        </p>
      </template>

      <!-- 动态表单 -->
      <template v-else-if="step?.type === 'fields'">
        <div class="space-y-3">
          <div v-for="field in step.fields" :key="field.name" class="space-y-1.5">
            <label class="text-xs font-medium">
              {{ resolveLocalizedText(field.label) || field.name }}
              <span v-if="field.required" class="text-destructive">*</span>
            </label>
            <AppTextarea
              v-if="field.type === 'textarea'"
              :model-value="fieldValues[field.name] ?? ''"
              :rows="4"
              :placeholder="resolveLocalizedText(field.placeholder)"
              :disabled="busy"
              @update:model-value="fieldValues[field.name] = String($event)"
            />
            <AppInput
              v-else
              :model-value="fieldValues[field.name] ?? ''"
              :type="field.type === 'password' ? 'password' : 'text'"
              :placeholder="resolveLocalizedText(field.placeholder)"
              :disabled="busy"
              autocomplete="off"
              @update:model-value="fieldValues[field.name] = String($event)"
            />
            <p v-if="field.description" class="text-[11px] text-muted-foreground">
              {{ resolveLocalizedText(field.description) }}
            </p>
          </div>
        </div>
        <AppButton variant="primary" size="sm" :loading="busy" @click="submitFields">继续</AppButton>
      </template>

      <!-- 登录完成 -->
      <template v-else-if="step?.type === 'done'">
        <div class="flex items-start gap-3">
          <CheckCircle2 class="mt-0.5 size-5 text-success" />
          <div class="space-y-1">
            <p class="font-medium">已登录</p>
            <p v-for="line in credentialText(step.credential)" :key="line" class="text-xs text-muted-foreground">
              {{ line }}
            </p>
          </div>
        </div>
      </template>

      <template v-else-if="!failed">
        <p class="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Loader2 class="size-3.5 animate-spin" /> 正在发起登录…
        </p>
      </template>

      <div
        v-if="expired && !ended"
        class="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        <span class="flex items-center gap-1.5"><AlertCircle class="size-3.5" /> 验证码已过期</span>
        <AppButton size="sm" variant="outline" @click="restartLogin">重新开始</AppButton>
      </div>

      <div
        v-else-if="failed"
        class="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        <span class="flex items-center gap-1.5"><AlertCircle class="size-3.5" /> {{ errorText }}</span>
        <AppButton size="sm" variant="outline" @click="ended ? restartLogin() : retryLogin()">
          {{ ended ? '重新开始' : '重试' }}
        </AppButton>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="emit('update:modelValue', false)">
        {{ step?.type === 'done' ? '完成' : '取消' }}
      </AppButton>
    </template>
  </AppDialog>
</template>
