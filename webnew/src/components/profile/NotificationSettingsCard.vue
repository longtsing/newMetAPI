<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Bell } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import { api } from '@/lib/api'
import { getCurrencyLabel } from '@/lib/currency'
import { formatQuota } from '@/lib/format'
import { normalizeUserSettings, type NotifyType } from '@/lib/user-settings'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

const auth = useAuthStore()
const system = useSystemStore()
const saving = ref(false)
const form = reactive(normalizeUserSettings(auth.user?.setting))

const methods: { label: string; value: NotifyType }[] = [
  { label: '邮件', value: 'email' },
  { label: 'Webhook', value: 'webhook' },
  { label: 'Bark', value: 'bark' },
  { label: 'Gotify', value: 'gotify' },
]

const barkTitleVar = '{{title}}'
const barkContentVar = '{{content}}'

const defaultThreshold = computed(() =>
  Number(system.status?.['quota_remind_threshold'] ?? 0)
)
const quotaRemindEnabled = computed(
  () => system.status?.['quota_remind_enabled'] !== false
)

function syncForm() {
  Object.assign(form, normalizeUserSettings(auth.user?.setting))
}

async function save() {
  saving.value = true
  try {
    const payload = {
      ...form,
      quota_warning_threshold: Number(form.quota_warning_threshold ?? 0),
      gotify_priority: Number(form.gotify_priority ?? 5),
    }
    await api.put('/api/user/setting', payload)
    await auth.fetchSelf()
    syncForm()
    toast.success('通知设置已保存')
  } catch (error) {
    toastFromError(error, '保存通知设置失败')
  } finally {
    saving.value = false
  }
}

onMounted(syncForm)
</script>

<template>
  <div class="card-surface p-5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Bell class="size-4 text-primary" />
        <p class="text-sm font-semibold">通知设置</p>
      </div>
      <AppButton size="sm" :loading="saving" @click="save">保存</AppButton>
    </div>

    <p v-if="!quotaRemindEnabled && !auth.isAdmin" class="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      当前站点未开启额度预警，您暂时无法接收通知。
    </p>

    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">通知方式</span>
        <select v-model="form.notify_type" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option v-for="method in methods" :key="method.value" :value="method.value">{{ method.label }}</option>
        </select>
      </label>
      <label class="block">
        <span class="mb-1.5 block text-xs font-medium">额度预警阈值（{{ getCurrencyLabel() }}，0 为站点默认）</span>
        <input v-model.number="form.quota_warning_threshold" type="number" min="0" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        <span class="mt-1 block text-[11px] text-muted-foreground">
          留空或填 0 则使用站点默认值（{{ formatQuota(defaultThreshold) }}）；余额低于阈值时提醒一次。
        </span>
      </label>
      <label v-if="form.notify_type === 'email'" class="block">
        <span class="mb-1.5 block text-xs font-medium">通知邮箱</span>
        <input v-model="form.notification_email" type="email" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="留空则使用账号邮箱" />
      </label>
      <label v-if="form.notify_type === 'webhook'" class="block">
        <span class="mb-1.5 block text-xs font-medium">Webhook URL</span>
        <input v-model="form.webhook_url" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="https://example.com/webhook" />
      </label>
      <label v-if="form.notify_type === 'webhook'" class="block">
        <span class="mb-1.5 block text-xs font-medium">Webhook Secret</span>
        <input v-model="form.webhook_secret" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="输入密钥" />
      </label>
      <label v-if="form.notify_type === 'bark'" class="block">
        <span class="mb-1.5 block text-xs font-medium">Bark 推送地址</span>
        <input v-model="form.bark_url" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="https://api.day.app/yourkey/{{title}}/{{content}}" />
        <span class="mt-1 block text-[11px] text-muted-foreground">模板变量：{{ barkTitleVar }}、{{ barkContentVar }}</span>
      </label>
      <label v-if="form.notify_type === 'gotify'" class="block">
        <span class="mb-1.5 block text-xs font-medium">Gotify 服务器地址</span>
        <input v-model="form.gotify_url" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="https://gotify.example.com" />
        <span class="mt-1 block text-[11px] text-muted-foreground">请填写 Gotify 服务的完整 URL。</span>
      </label>
      <label v-if="form.notify_type === 'gotify'" class="block">
        <span class="mb-1.5 block text-xs font-medium">Gotify 应用令牌</span>
        <input v-model="form.gotify_token" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="输入应用令牌" />
        <span class="mt-1 block text-[11px] text-muted-foreground">令牌可在 Gotify 应用中获取。</span>
      </label>
      <label v-if="form.notify_type === 'gotify'" class="block">
        <span class="mb-1.5 block text-xs font-medium">消息优先级</span>
        <input v-model.number="form.gotify_priority" type="number" min="0" max="10" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        <span class="mt-1 block text-[11px] text-muted-foreground">0（最低）到 10（最高），默认 5。</span>
      </label>
    </div>

    <div v-if="form.notify_type === 'gotify'" class="mt-4 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
      <p class="mb-1.5 text-sm font-medium">安装步骤</p>
      <ol class="list-decimal space-y-1 pl-5">
        <li>在 Gotify 服务器中创建一个应用（Application）。</li>
        <li>复制该应用的应用令牌（App Token）。</li>
        <li>在上方填入 Gotify 服务器地址和应用令牌并保存。</li>
      </ol>
      <p class="mt-2">
        更多信息：
        <a href="https://gotify.net/" target="_blank" rel="noopener noreferrer" class="text-primary underline underline-offset-4">Gotify 文档</a>
      </p>
    </div>

    <div class="mt-4 space-y-2 border-t border-border pt-4">
      <p class="text-sm font-medium">接收的通知</p>
      <label class="flex items-start gap-2 text-xs">
        <input v-model="form.quota_warning_enabled" type="checkbox" class="mt-0.5" />
        <span>
          低余额提醒
          <span class="mt-0.5 block text-[11px] text-muted-foreground">余额低于阈值时通过上方选定的方式提醒一次。</span>
        </span>
      </label>
      <label class="flex items-start gap-2 text-xs">
        <input v-model="form.accept_unset_model_ratio_model" type="checkbox" class="mt-0.5" />
        <span>
          允许未配置倍率的模型
          <span class="mt-0.5 block text-[11px] text-muted-foreground">允许使用未配置价格的模型。</span>
        </span>
      </label>
      <label v-if="auth.isAdmin" class="flex items-start gap-2 text-xs">
        <input v-model="form.channel_notify_enabled" type="checkbox" class="mt-0.5" />
        <span>
          渠道通知（管理员）
          <span class="mt-0.5 block text-[11px] text-muted-foreground">渠道被自动禁用/启用，或全渠道测试完成时通知。</span>
        </span>
      </label>
      <label v-if="auth.isAdmin" class="flex items-start gap-2 text-xs">
        <input v-model="form.upstream_model_update_notify_enabled" type="checkbox" class="mt-0.5" />
        <span>
          上游模型更新通知（管理员）
          <span class="mt-0.5 block text-[11px] text-muted-foreground">定时检测发现上游模型变化或检测失败时，通过选定的方式发送汇总通知。</span>
        </span>
      </label>
    </div>
  </div>
</template>
