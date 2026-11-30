<script setup lang="ts">
import { computed, onMounted, ref, type Component } from 'vue'
import {
  Github,
  Link2,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Shield,
  Terminal,
  Unlink,
} from 'lucide-vue-next'

import EmailBindingDialog from '@/components/profile/EmailBindingDialog.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'
import { useSystemStore } from '@/stores/system'

interface CustomBinding {
  provider_id?: number
  provider_name?: string
  provider_slug?: string
  provider_icon?: string
  provider_user_id?: string
}

interface BindingRow {
  key: string
  label: string
  icon: Component
  bound: boolean
  value: string
  providerId?: number
}

interface OAuthStateResponse {
  success?: boolean
  message?: string
  data?: { flow_token?: string; state?: string; authorization_url?: string }
}

const auth = useAuthStore()
const security = useSecurityStore()
const system = useSystemStore()

const customBindings = ref<CustomBinding[]>([])
const loading = ref(false)
const busy = ref('')

const emailOpen = ref(false)
const wechatOpen = ref(false)
const wechatCode = ref('')
const unbindTarget = ref<BindingRow | null>(null)

function fieldValue(field: string): string {
  const value = auth.user?.[field]
  return typeof value === 'string' ? value.trim() : ''
}

const builtinRows = computed<BindingRow[]>(() => [
  { key: 'email', label: '邮箱', icon: Mail, bound: !!fieldValue('email'), value: fieldValue('email') },
  { key: 'wechat', label: '微信', icon: MessageCircle, bound: !!fieldValue('wechat_id'), value: fieldValue('wechat_id') },
  { key: 'github', label: 'GitHub', icon: Github, bound: !!fieldValue('github_id'), value: fieldValue('github_id') },
  { key: 'discord', label: 'Discord', icon: MessageSquare, bound: !!fieldValue('discord_id'), value: fieldValue('discord_id') },
  { key: 'oidc', label: 'OIDC', icon: Shield, bound: !!fieldValue('oidc_id'), value: fieldValue('oidc_id') },
  { key: 'telegram', label: 'Telegram', icon: Send, bound: !!fieldValue('telegram_id'), value: fieldValue('telegram_id') },
  { key: 'linuxdo', label: 'LinuxDO', icon: Terminal, bound: !!fieldValue('linux_do_id'), value: fieldValue('linux_do_id') },
])

const customRows = computed<BindingRow[]>(() =>
  customBindings.value.map((item) => ({
    key: item.provider_slug || String(item.provider_id ?? ''),
    label: item.provider_name || item.provider_slug || '第三方账号',
    icon: Link2,
    bound: true,
    value: item.provider_user_id || item.provider_name || '',
    providerId: item.provider_id,
  }))
)

const rows = computed(() => [...builtinRows.value, ...customRows.value])

const unbindOpen = computed({
  get: () => unbindTarget.value !== null,
  set: (value: boolean) => {
    if (!value) unbindTarget.value = null
  },
})

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success: boolean; data?: CustomBinding[] }>('/api/user/oauth/bindings')
    customBindings.value = Array.isArray(res.data) ? res.data : []
    await auth.fetchSelf()
  } catch (error) {
    toastFromError(error, '加载账号绑定失败')
  } finally {
    loading.value = false
  }
}

function buildAuthorizationUrl(provider: string, state: string): string {
  const status = system.status || {}
  const str = (key: string) => (typeof status[key] === 'string' ? (status[key] as string) : '')
  const clientId = str(`${provider}_client_id`)
  switch (provider) {
    case 'github':
      return `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(clientId)}&state=${encodeURIComponent(state)}&scope=user:email`
    case 'discord': {
      const url = new URL('https://discord.com/oauth2/authorize')
      url.searchParams.set('client_id', clientId)
      url.searchParams.set('redirect_uri', `${window.location.origin}/oauth/discord`)
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('scope', 'identify+openid')
      url.searchParams.set('state', state)
      return url.toString()
    }
    case 'oidc': {
      const endpoint = str('oidc_authorization_endpoint')
      if (!endpoint) return ''
      const url = new URL(endpoint)
      url.searchParams.set('client_id', str('oidc_client_id'))
      url.searchParams.set('redirect_uri', `${window.location.origin}/oauth/oidc`)
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('scope', 'openid profile email')
      url.searchParams.set('state', state)
      return url.toString()
    }
    case 'linuxdo':
      return `https://connect.linux.do/oauth2/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&state=${encodeURIComponent(state)}`
    default:
      return ''
  }
}

async function startOAuth(provider: string, label: string) {
  busy.value = provider
  try {
    const proof = await security.requestProof({
      scope: 'account.binding.bind',
      context: { provider },
      title: '验证绑定操作',
      description: `绑定 ${label} 需要重新验证身份。`,
    })
    if (!proof) return
    const res = await api.post<OAuthStateResponse>(
      '/api/oauth/state',
      { provider, intent: 'bind' },
      { headers: security.proofHeaders(proof) }
    )
    const state = res.data?.flow_token ?? res.data?.state ?? ''
    if (!state) throw new Error(res.message || '绑定流程初始化失败')
    const url = res.data?.authorization_url || buildAuthorizationUrl(provider, state)
    if (url) {
      window.location.href = url
      return
    }
    // 无授权地址时交由后端 /api/oauth/{provider} 处理跳转。
    window.location.href = `/api/oauth/${encodeURIComponent(provider)}?state=${encodeURIComponent(state)}`
  } catch (error) {
    toastFromError(error, '绑定失败')
  } finally {
    busy.value = ''
  }
}

async function bindWechat() {
  if (!wechatCode.value.trim()) {
    toast.error('请输入微信授权码')
    return
  }
  busy.value = 'wechat'
  try {
    const proof = await security.requestProof({
      scope: 'account.binding.bind',
      context: { provider: 'wechat', code: wechatCode.value.trim() },
      title: '验证绑定微信',
      description: '绑定微信需要重新验证身份。',
    })
    if (!proof) return
    await api.post('/api/oauth/wechat/bind', { code: wechatCode.value.trim() }, { headers: security.proofHeaders(proof) })
    toast.success('微信绑定成功')
    wechatOpen.value = false
    wechatCode.value = ''
    await load()
  } catch (error) {
    toastFromError(error, '绑定微信失败')
  } finally {
    busy.value = ''
  }
}

function onBind(row: BindingRow) {
  if (row.key === 'email') {
    emailOpen.value = true
  } else if (row.key === 'wechat') {
    wechatCode.value = ''
    wechatOpen.value = true
  } else {
    void startOAuth(row.key, row.label)
  }
}

async function confirmUnbind() {
  const row = unbindTarget.value
  if (!row) return
  unbindTarget.value = null
  const provider = row.providerId !== undefined ? String(row.providerId) : row.key
  busy.value = provider
  try {
    const proof = await security.requestProof({
      scope: 'account.binding.unbind',
      context: { provider: row.key, provider_id: row.providerId },
      title: '验证解绑操作',
      description: `解除 ${row.label} 绑定需要重新验证身份。`,
    })
    if (!proof) return
    await api.delete(`/api/user/oauth/bindings/${encodeURIComponent(provider)}`, undefined, {
      headers: security.proofHeaders(proof),
    })
    toast.success(`${row.label} 绑定已解除`)
    await load()
  } catch (error) {
    toastFromError(error, '解绑失败')
  } finally {
    busy.value = ''
  }
}

onMounted(() => {
  void system.load()
  void load()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <div>
        <p class="text-sm font-semibold">账号绑定</p>
        <p class="mt-1 text-xs text-muted-foreground">管理第三方登录方式的绑定状态</p>
      </div>
    </div>

    <div v-if="loading" class="py-6 text-center text-xs text-muted-foreground">加载中…</div>
    <div v-else class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <div v-for="row in rows" :key="row.key" class="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2">
        <div class="flex min-w-0 items-center gap-2">
          <div class="shrink-0 rounded-md bg-muted p-1.5 text-muted-foreground">
            <component :is="row.icon" class="size-4" />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <p class="truncate text-xs font-medium">{{ row.label }}</p>
              <AppBadge v-if="row.bound" variant="success">已绑定</AppBadge>
            </div>
            <p class="truncate text-[11px] text-muted-foreground">{{ row.value || '未绑定' }}</p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <AppButton
            size="sm"
            variant="outline"
            class="h-7 px-2.5 text-xs"
            :loading="busy === row.key"
            @click="onBind(row)"
          >
            {{ row.key === 'email' && row.bound ? '更换' : '绑定' }}
          </AppButton>
          <AppButton
            v-if="row.bound"
            variant="ghost"
            size="icon"
            class="size-7"
            :title="`解除 ${row.label} 绑定`"
            @click="unbindTarget = row"
          >
            <Unlink class="size-3.5 text-destructive" />
          </AppButton>
        </div>
      </div>
    </div>

    <AppDialog
      v-model="wechatOpen"
      title="绑定微信"
      description="扫描微信二维码后，将获取的授权码填入下方。"
      size="sm"
    >
      <div class="space-y-1.5">
        <label class="text-xs font-medium">授权码</label>
        <AppInput v-model="wechatCode" placeholder="请输入微信授权码" />
      </div>
      <template #footer>
        <AppButton variant="outline" @click="wechatOpen = false">取消</AppButton>
        <AppButton :loading="busy === 'wechat'" @click="bindWechat">确认绑定</AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="unbindOpen"
      title="确认解绑"
      :description="`确定要解除 ${unbindTarget?.label || ''} 绑定吗？解绑后可能无法通过该方式登录。`"
      size="sm"
    >
      <template #footer>
        <AppButton variant="outline" @click="unbindTarget = null">取消</AppButton>
        <AppButton variant="destructive" @click="confirmUnbind">确认解绑</AppButton>
      </template>
    </AppDialog>

    <EmailBindingDialog v-model="emailOpen" />
  </div>
</template>
