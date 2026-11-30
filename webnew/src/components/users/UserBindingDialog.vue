<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Eye, EyeOff, Unlink } from 'lucide-vue-next'

import type { UserDetail } from '@/types/user'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { useSecurityStore } from '@/stores/security'
import { useSystemStore } from '@/stores/system'

interface CustomBinding {
  id?: number
  provider_id?: number
  provider?: string
  provider_name?: string
  provider_user_id?: string
  email?: string
  created_at?: number
  [key: string]: unknown
}

interface BindingItem {
  key: string
  label: string
  value: string
  type: 'builtin' | 'custom'
  builtinKey?: string
  providerId?: number
  isBound: boolean
  isEnabled: boolean
}

const props = defineProps<{
  modelValue: boolean
  user: UserDetail
}>()

const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const security = useSecurityStore()
const system = useSystemStore()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const BUILTIN_BINDINGS = [
  { key: 'email', label: '邮箱', statusKey: null },
  { key: 'github_id', label: 'GitHub', statusKey: 'github_oauth' },
  { key: 'discord_id', label: 'Discord', statusKey: 'discord_oauth' },
  { key: 'wechat_id', label: '微信', statusKey: 'wechat_login' },
  { key: 'oidc_id', label: 'OIDC', statusKey: 'oidc_enabled' },
  { key: 'telegram_id', label: 'Telegram', statusKey: 'telegram_oauth' },
  { key: 'linux_do_id', label: 'Linux DO', statusKey: 'linuxdo_oauth' },
] as const

const detail = ref<UserDetail | null>(null)
const customBindings = ref<CustomBinding[]>([])
const statusInfo = ref<Record<string, unknown> | null>(null)
const loading = ref(false)
const busy = ref('')
const showBoundOnly = ref(true)
const unbindTarget = ref<BindingItem | null>(null)
const confirmOpen = ref(false)

watch(
  () => [props.modelValue, props.user.id] as const,
  async ([isOpen]) => {
    if (!isOpen) {
      detail.value = null
      customBindings.value = []
      return
    }
    showBoundOnly.value = true
    loading.value = true
    try {
      const [detailRes, bindingsRes] = await Promise.all([
        api.get<{ success: boolean; data?: UserDetail }>(`/api/user/${props.user.id}`),
        api
          .get<{ success: boolean; data?: CustomBinding[] }>(`/api/user/${props.user.id}/oauth/bindings`)
          .catch(() => ({ data: [] as CustomBinding[] })),
      ])
      detail.value = detailRes.data ?? props.user
      customBindings.value = bindingsRes.data ?? []
    } catch (error) {
      toastFromError(error, '加载绑定信息失败')
    } finally {
      loading.value = false
    }
    try {
      statusInfo.value = await system.load()
    } catch {
      statusInfo.value = null
    }
  },
  { immediate: true }
)

function bindingValue(key: string): string {
  const value = detail.value?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

function statusFlag(key: string): boolean {
  const status = statusInfo.value
  if (!status) return false
  const direct = status[key]
  if (key === 'github_oauth' && direct === undefined) return Boolean(status.oauth_github)
  return Boolean(direct)
}

const allBindings = computed<BindingItem[]>(() => {
  const items: BindingItem[] = []

  for (const field of BUILTIN_BINDINGS) {
    const value = bindingValue(field.key)
    items.push({
      key: field.key,
      label: field.label,
      value,
      type: 'builtin',
      builtinKey: field.key,
      isBound: !!value,
      isEnabled: field.statusKey === null ? true : statusFlag(field.statusKey),
    })
  }

  const rawProviders = statusInfo.value?.custom_oauth_providers
  const providers = Array.isArray(rawProviders)
    ? (rawProviders as { id: number; name?: string; icon?: string }[])
    : []
  const seen = new Set<number>()
  for (const provider of providers) {
    if (typeof provider.id !== 'number') continue
    seen.add(provider.id)
    const binding = customBindings.value.find((item) => (item.provider_id ?? item.id) === provider.id)
    items.push({
      key: `oauth_${provider.id}`,
      label: provider.name || `OAuth #${provider.id}`,
      value: binding?.provider_user_id || binding?.email || '',
      type: 'custom',
      providerId: provider.id,
      isBound: !!binding,
      isEnabled: true,
    })
  }

  for (const binding of customBindings.value) {
    const providerId = binding.provider_id ?? binding.id
    if (providerId === undefined || seen.has(providerId)) continue
    items.push({
      key: `oauth_${providerId}`,
      label: binding.provider_name || binding.provider || `OAuth #${providerId}`,
      value: binding.provider_user_id || binding.email || '',
      type: 'custom',
      providerId,
      isBound: true,
      isEnabled: false,
    })
  }

  return items
})

const displayedBindings = computed(() =>
  showBoundOnly.value ? allBindings.value.filter((item) => item.isBound) : allBindings.value
)
const boundCount = computed(() => allBindings.value.filter((item) => item.isBound).length)

function askUnbind(target: BindingItem) {
  unbindTarget.value = target
  confirmOpen.value = true
}

async function confirmUnbind() {
  const target = unbindTarget.value
  if (!target) return
  // 先关闭确认框，避免与二次验证弹窗的遮罩叠加。
  confirmOpen.value = false
  unbindTarget.value = null
  busy.value = target.key
  try {
    const verification = {
      scope: 'admin.user.binding.clear' as const,
      title: '验证解绑操作',
      description: `解除 ${props.user.username} 的 ${target.label} 绑定需要重新验证身份。`,
    }
    if (target.type === 'builtin' && target.builtinKey) {
      const proof = await security.requestProof({
        ...verification,
        context: { user_id: props.user.id, binding_type: target.builtinKey },
      })
      if (!proof) return
      await api.delete(`/api/user/${props.user.id}/bindings/${target.builtinKey}`, undefined, {
        headers: security.proofHeaders(proof),
      })
      if (detail.value) detail.value[target.builtinKey] = ''
    } else if (target.providerId !== undefined) {
      const proof = await security.requestProof({
        ...verification,
        context: { user_id: props.user.id, provider_id: target.providerId },
      })
      if (!proof) return
      await api.delete(`/api/user/${props.user.id}/oauth/bindings/${target.providerId}`, undefined, {
        headers: security.proofHeaders(proof),
      })
      customBindings.value = customBindings.value.filter(
        (item) => (item.provider_id ?? item.id) !== target.providerId
      )
    }
    toast.success(`${target.label} 绑定已解除`)
  } catch (error) {
    toastFromError(error, '解绑失败')
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <AppDialog
    v-model="open"
    title="管理账号绑定"
    :description="`管理 ${props.user.username} 的登录方式绑定`"
    size="lg"
  >
    <div v-if="loading" class="py-8 text-center text-sm text-muted-foreground">加载中…</div>
    <div v-else class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs text-muted-foreground">
          {{ detail?.username || props.user.username }}（ID: {{ detail?.id ?? props.user.id }}）
        </p>
        <AppButton variant="ghost" size="sm" @click="showBoundOnly = !showBoundOnly">
          <Eye v-if="showBoundOnly" class="size-3.5" />
          <EyeOff v-else class="size-3.5" />
          {{ showBoundOnly ? '显示全部' : '仅显示已绑定' }}
        </AppButton>
      </div>

      <div
        v-if="!displayedBindings.length"
        class="rounded-lg border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground"
      >
        {{ showBoundOnly ? '该用户暂无绑定' : '暂无可用的登录方式' }}
      </div>
      <div v-else class="divide-y divide-border rounded-lg border border-border">
        <div
          v-for="binding in displayedBindings"
          :key="binding.key"
          class="flex items-center justify-between gap-3 px-3 py-2.5"
          :class="binding.isBound ? '' : 'opacity-50'"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-medium">{{ binding.label }}</span>
              <AppBadge v-if="!binding.isEnabled" variant="secondary">已禁用</AppBadge>
            </div>
            <p class="truncate text-[11px] text-muted-foreground">
              {{ binding.isBound ? binding.value : '未绑定' }}
            </p>
          </div>
          <AppButton
            v-if="binding.isBound"
            variant="ghost"
            size="icon"
            :title="`解除 ${binding.label} 绑定`"
            :loading="busy === binding.key"
            @click="askUnbind(binding)"
          >
            <Unlink class="size-3.5 text-destructive" />
          </AppButton>
        </div>
      </div>

      <p class="text-[11px] text-muted-foreground">
        已绑定: {{ boundCount }} / {{ allBindings.length }}
      </p>
    </div>
  </AppDialog>

  <AppDialog
    v-model="confirmOpen"
    title="确认解绑"
    :description="`解除 ${unbindTarget?.label || ''} 绑定后，该用户将无法通过此方式登录。`"
    size="sm"
  >
    <p class="text-sm">
      确认解除 <span class="font-medium">{{ unbindTarget?.label }}</span> 的绑定吗？此操作需要重新验证管理员身份。
    </p>
    <template #footer>
      <AppButton variant="outline" @click="confirmOpen = false">取消</AppButton>
      <AppButton variant="destructive" @click="confirmUnbind">确认解绑</AppButton>
    </template>
  </AppDialog>
</template>
