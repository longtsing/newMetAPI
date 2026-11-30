<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Monitor, ShieldCheck } from 'lucide-vue-next'

import AccessTokenManager from '@/components/security/AccessTokenManager.vue'
import AccountBindingsCard from '@/components/security/AccountBindingsCard.vue'
import ChangePasswordCard from '@/components/security/ChangePasswordCard.vue'
import DeleteAccountCard from '@/components/security/DeleteAccountCard.vue'
import PasskeyCard from '@/components/security/PasskeyCard.vue'
import PrivacyCard from '@/components/security/PrivacyCard.vue'
import TwoFactorManager from '@/components/security/TwoFactorManager.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface SessionItem {
  id?: string
  sid?: string
  ip?: string
  user_agent?: string
  created_at?: number
  last_active_at?: number
  expires_at?: number
  current?: boolean
}

const router = useRouter()
const auth = useAuthStore()

const sessions = ref<SessionItem[]>([])
const loading = ref(false)
const revoking = ref(false)
const revokeTarget = ref<SessionItem | null>(null)
const othersOpen = ref(false)

const revokeOpen = computed({
  get: () => revokeTarget.value !== null,
  set: (value: boolean) => {
    if (!value) revokeTarget.value = null
  },
})

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success: boolean; data?: SessionItem[] }>('/api/user/sessions')
    sessions.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    toastFromError(error, '加载登录会话失败')
  } finally {
    loading.value = false
  }
}

async function revokeOthers() {
  revoking.value = true
  try {
    await api.post('/api/user/sessions/revoke-others')
    toast.success('已退出其他设备')
    othersOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '操作失败')
  } finally {
    revoking.value = false
  }
}

function askRevoke(session: SessionItem) {
  revokeTarget.value = session
}

async function confirmRevoke() {
  const session = revokeTarget.value
  if (!session) return
  const sid = session.sid || session.id
  if (!sid) return
  revoking.value = true
  try {
    await api.delete(`/api/user/sessions/${encodeURIComponent(sid)}`)
    revokeTarget.value = null
    if (session.current) {
      auth.clear()
      await router.replace('/sign-in')
      return
    }
    toast.success('会话已撤销')
    await load()
  } catch (error) {
    toastFromError(error, '撤销会话失败')
  } finally {
    revoking.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="安全与访问" description="管理两步验证、访问令牌与登录会话" :icon="ShieldCheck" />

    <div class="grid gap-4 md:grid-cols-2">
      <AppCard>
        <TwoFactorManager />
      </AppCard>

      <AppCard>
        <p class="text-sm font-semibold">登录保护建议</p>
        <ul class="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
          <li>· 使用独立强密码，避免与其他站点复用。</li>
          <li>· 为管理员账号开启两步验证。</li>
          <li>· 密钥按环境拆分，生产密钥不要在本地或代码仓库中留存。</li>
          <li>· 定期清理长期未使用的 API 密钥、访问令牌与登录会话。</li>
        </ul>
      </AppCard>
    </div>

    <AppCard>
      <ChangePasswordCard />
    </AppCard>

    <AppCard>
      <AccountBindingsCard />
    </AppCard>

    <AppCard>
      <PasskeyCard />
    </AppCard>

    <AppCard>
      <PrivacyCard />
    </AppCard>

    <AppCard>
      <AccessTokenManager />
    </AppCard>

    <AppCard class="p-0" :padded="false">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div class="flex items-center gap-2">
          <Monitor class="size-4 text-muted-foreground" />
          <p class="text-sm font-semibold">登录会话</p>
        </div>
        <AppButton size="sm" variant="outline" @click="othersOpen = true">
          退出其他设备
        </AppButton>
      </div>

      <div class="divide-y divide-border">
        <div v-for="(session, index) in sessions" :key="session.id ?? session.sid ?? index" class="flex flex-wrap items-center gap-3 px-5 py-3">
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-2 text-sm font-medium">
              {{ session.ip || '未知 IP' }}
              <AppBadge v-if="session.current" variant="success">当前会话</AppBadge>
            </p>
            <p class="mt-0.5 truncate text-[11px] text-muted-foreground">{{ session.user_agent || '未知客户端' }}</p>
          </div>
          <div class="text-right text-[11px] text-muted-foreground">
            <p>登录 {{ formatDateTime(session.created_at) }}</p>
            <p>活跃 {{ formatDateTime(session.last_active_at) }}</p>
            <p>过期 {{ formatDateTime(session.expires_at) }}</p>
          </div>
          <AppButton
            size="sm"
            :variant="session.current ? 'outline' : 'ghost'"
            @click="askRevoke(session)"
          >
            {{ session.current ? '退出登录' : '撤销' }}
          </AppButton>
        </div>
        <div v-if="loading" class="px-5 py-8 text-center text-xs text-muted-foreground">正在加载…</div>
        <div v-else-if="!sessions.length" class="px-5 py-8 text-center text-xs text-muted-foreground">
          暂无会话记录
        </div>
      </div>
    </AppCard>

    <AppCard>
      <DeleteAccountCard />
    </AppCard>

    <AppDialog
      v-model="revokeOpen"
      :title="revokeTarget?.current ? '退出当前登录？' : '撤销会话？'"
      :description="revokeTarget?.current
        ? '退出后当前设备将立即失去访问权，需要重新登录。'
        : '该会话将立即失去访问权，需要重新登录。'"
      size="sm"
    >
      <template #footer>
        <AppButton variant="outline" @click="revokeOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="revoking" @click="confirmRevoke">
          {{ revokeTarget?.current ? '退出登录' : '撤销会话' }}
        </AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="othersOpen"
      title="退出其他设备？"
      description="其他所有设备将立即失去访问权，当前设备保持登录。"
      size="sm"
    >
      <template #footer>
        <AppButton variant="outline" @click="othersOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="revoking" @click="revokeOthers">退出其他设备</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
