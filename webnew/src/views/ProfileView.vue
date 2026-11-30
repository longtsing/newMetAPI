<script setup lang="ts">
import { computed, ref } from 'vue'
import { Mail, Save, UserRound } from 'lucide-vue-next'

import CheckinCard from '@/components/profile/CheckinCard.vue'
import EmailBindingDialog from '@/components/profile/EmailBindingDialog.vue'
import LanguageCard from '@/components/profile/LanguageCard.vue'
import NotificationSettingsCard from '@/components/profile/NotificationSettingsCard.vue'
import SidebarModulesCard from '@/components/profile/SidebarModulesCard.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppCard from '@/components/ui/AppCard.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatNumber, formatQuota, roleLabel } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const displayName = ref(auth.user?.display_name || '')
const email = ref(auth.user?.email || '')
const saving = ref(false)
const bindingOpen = ref(false)

const user = computed(() => auth.user)
const identityRows = computed(() => [
  { label: '用户 ID', value: user.value?.id ? `#${user.value.id}` : '—' },
  { label: '用户名', value: user.value?.username || '—' },
  { label: '分组', value: user.value?.group || 'default' },
  { label: '角色', value: roleLabel(user.value?.role) },
])

async function save() {
  saving.value = true
  try {
    // 后端 UpdateSelf 仅接受 display_name / password 等字段，邮箱需走验证绑定流程。
    await api.put('/api/user/self', {
      display_name: displayName.value.trim(),
    })
    auth.refreshUser({ display_name: displayName.value.trim() })
    toast.success('资料已更新')
  } catch (error) {
    toastFromError(error, '更新失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="个人资料" description="管理账号展示信息与联系方式" :icon="UserRound" />

    <div class="grid gap-4 lg:grid-cols-3">
      <AppCard class="lg:col-span-1">
        <div class="flex flex-col items-center py-4 text-center">
          <div class="flex size-16 items-center justify-center rounded-full bg-primary/15 text-2xl font-semibold text-primary">
            {{ auth.initials }}
          </div>
          <p class="mt-3 text-base font-semibold">{{ auth.displayName }}</p>
          <p class="mt-0.5 text-xs text-muted-foreground">{{ user?.email || '未绑定邮箱' }}</p>
          <div class="mt-3 flex items-center gap-1.5">
            <AppBadge variant="outline">{{ user?.group || 'default' }}</AppBadge>
            <AppBadge :variant="auth.isAdmin ? 'info' : 'secondary'">{{ roleLabel(user?.role) }}</AppBadge>
          </div>
        </div>

        <dl class="mt-2 divide-y divide-border text-xs">
          <div v-for="row in identityRows" :key="row.label" class="flex items-center justify-between py-2.5">
            <dt class="text-muted-foreground">{{ row.label }}</dt>
            <dd class="font-medium">{{ row.value }}</dd>
          </div>
        </dl>
      </AppCard>

      <div class="space-y-4 lg:col-span-2">
        <AppCard>
          <p class="text-sm font-semibold">账号额度</p>
          <div class="mt-3 grid grid-cols-3 gap-3">
            <div class="rounded-xl bg-muted/50 px-3 py-3">
              <p class="text-[11px] text-muted-foreground">可用余额</p>
              <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatQuota(user?.quota) }}</p>
            </div>
            <div class="rounded-xl bg-muted/50 px-3 py-3">
              <p class="text-[11px] text-muted-foreground">累计消费</p>
              <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatQuota(user?.used_quota) }}</p>
            </div>
            <div class="rounded-xl bg-muted/50 px-3 py-3">
              <p class="text-[11px] text-muted-foreground">请求总数</p>
              <p class="mt-1 text-lg font-semibold tabular-nums">{{ formatNumber(user?.request_count) }}</p>
            </div>
          </div>
        </AppCard>

        <AppCard>
          <p class="text-sm font-semibold">基本资料</p>
          <div class="mt-4 grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">显示名称</label>
              <AppInput v-model="displayName" placeholder="用于控制台展示的名称" />
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">联系邮箱</label>
              <div class="flex gap-2">
                <AppInput v-model="email" type="email" placeholder="尚未绑定" disabled />
                <AppButton variant="outline" @click="bindingOpen = true">
                  <Mail class="size-4" /> 绑定
                </AppButton>
              </div>
            </div>
          </div>
          <div class="mt-4 flex justify-end">
            <AppButton :loading="saving" @click="save">
              <Save class="size-4" /> 保存资料
            </AppButton>
          </div>
          <p class="mt-2 text-[11px] text-muted-foreground">邮箱绑定/更换需完成安全验证与邮件验证码确认。</p>
        </AppCard>
      </div>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <CheckinCard />
      <LanguageCard />
      <NotificationSettingsCard />
      <SidebarModulesCard />
    </div>

    <EmailBindingDialog v-model="bindingOpen" />
  </div>
</template>
