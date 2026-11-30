<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { KeyRound } from 'lucide-vue-next'

import PasswordStrengthHint from '@/components/users/PasswordStrengthHint.vue'
import UserQuotaDialog from '@/components/users/UserQuotaDialog.vue'
import type { PermissionCatalog, UserDetail } from '@/types/user'
import AppButton from '@/components/ui/AppButton.vue'
import AppDrawer from '@/components/ui/AppDrawer.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { api } from '@/lib/api'
import { formatQuota, roleLabel } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useSecurityStore } from '@/stores/security'

const props = defineProps<{
  modelValue: boolean
  user: UserDetail | null
  groups: string[]
  catalog: PermissionCatalog | null
  canManagePermissions: boolean
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const security = useSecurityStore()

const loading = ref(false)
const saving = ref(false)
const quotaDialogOpen = ref(false)
const currentUser = ref<UserDetail | null>(null)
const customBindings = ref<CustomOAuthBinding[]>([])

const isUpdate = computed(() => !!props.user || !!currentUser.value)

const form = ref({
  username: '',
  display_name: '',
  password: '',
  role: 1,
  group: 'default',
  remark: '',
  admin_permissions: {} as Record<string, Record<string, boolean>>,
})

// 新建时不能创建 Root，只提供普通用户(1)和管理员(10)。
// 编辑时不显示角色选择，角色升降级由列表操作菜单处理。
const roleOptions = [
  { label: '普通用户', value: 1 },
  { label: '管理员', value: 10 },
]

/** 内置登录方式绑定字段（含 Linux DO）。 */
const BINDING_FIELDS = [
  { key: 'github_id', label: 'GitHub ID' },
  { key: 'discord_id', label: 'Discord ID' },
  { key: 'oidc_id', label: 'OIDC ID' },
  { key: 'wechat_id', label: 'WeChat ID' },
  { key: 'email', label: 'Email' },
  { key: 'telegram_id', label: 'Telegram ID' },
  { key: 'linux_do_id', label: 'Linux DO ID' },
] as const

interface CustomOAuthBinding {
  provider_id?: number
  provider_name?: string
  provider?: string
  provider_user_id?: string
  email?: string
  [key: string]: unknown
}

const groupOptions = computed(() =>
  (props.groups.length ? props.groups : ['default']).map((group) => ({ label: group, value: group }))
)

const permissionResources = computed(() => props.catalog?.resources ?? [])

const title = computed(() => (isUpdate.value ? '编辑用户' : '新建用户'))

watch(
  () => [props.modelValue, props.user?.id] as const,
  async ([open, id]) => {
    if (!open) return
    currentUser.value = props.user
    if (props.user) {
      loading.value = true
      try {
        const res = await api.get<{ success: boolean; data?: UserDetail }>(`/api/user/${props.user.id}`)
        currentUser.value = res.data ?? props.user
      } catch (error) {
        toastFromError(error, '加载用户详情失败')
      } finally {
        loading.value = false
      }
      try {
        const bindingsRes = await api.get<{ success: boolean; data?: CustomOAuthBinding[] }>(
          `/api/user/${props.user.id}/oauth/bindings`
        )
        customBindings.value = bindingsRes.data ?? []
      } catch {
        customBindings.value = []
      }
    } else {
      customBindings.value = []
    }
    const target = currentUser.value
    form.value = {
      username: target?.username ?? '',
      display_name: target?.display_name ?? '',
      password: '',
      role: target?.role ?? 1,
      group: target?.group || 'default',
      remark: target?.remark || '',
      admin_permissions: JSON.parse(JSON.stringify(target?.admin_permissions ?? {})),
    }
  },
  { immediate: true }
)

function togglePermission(resource: string, action: string, value: boolean) {
  const next = { ...form.value.admin_permissions }
  const resourcePermissions = { ...(next[resource] ?? {}) }
  resourcePermissions[action] = value
  next[resource] = resourcePermissions
  form.value.admin_permissions = next
}

function hasPermission(resource: string, action: string): boolean {
  return form.value.admin_permissions[resource]?.[action] === true
}

function bindingValue(key: string): string {
  const value = currentUser.value?.[key]
  return typeof value === 'string' && value.trim() ? value : ''
}

function customBindingLabel(binding: CustomOAuthBinding): string {
  return binding.provider_name || binding.provider || `OAuth #${binding.provider_id ?? '-'}`
}

function customBindingValue(binding: CustomOAuthBinding): string {
  return binding.provider_user_id || binding.email || ''
}

function close() {
  emit('update:modelValue', false)
}

async function save() {
  if (!form.value.username.trim()) {
    toast.error('请填写用户名')
    return
  }
  if (!isUpdate.value && !form.value.password) {
    toast.error('请填写初始密码')
    return
  }
  if (form.value.password) {
    const length = [...form.value.password].length
    if (length < 8 || length > 128) {
      toast.error('密码长度需为 8–128 个字符')
      return
    }
  }

  saving.value = true
  try {
    const target = currentUser.value
    const payload: Record<string, unknown> = {
      username: form.value.username.trim(),
      display_name: form.value.display_name.trim() || form.value.username.trim(),
    }
    if (form.value.password) payload.password = form.value.password

    if (target) {
      payload.id = target.id
      payload.group = form.value.group
      payload.remark = form.value.remark || undefined

      const normalized: Record<string, Record<string, boolean>> = {}
      permissionResources.value.forEach((resource) => {
        const actions = resource.actions.filter((action) => hasPermission(resource.resource, action.action))
        if (actions.length) {
          normalized[resource.resource] = Object.fromEntries(actions.map((action) => [action.action, true]))
        }
      })
      if (Object.keys(normalized).length) payload.admin_permissions = normalized
      else payload.admin_permissions = {}
    } else {
      payload.role = form.value.role
    }

    let proof: string | null = null
    const needsProof =
      (form.value.password && !!target) ||
      (!target && form.value.role >= 10) ||
      (!!target && !!payload.admin_permissions && Object.keys(payload.admin_permissions).length > 0)

    if (needsProof) {
      proof = await security.requestProof({
        scope: target ? 'admin.user.update' : 'admin.user.create',
        context: target ? { user_id: target.id } : { role: form.value.role },
        title: target ? '验证管理员身份' : '验证创建权限',
        description: target
          ? `修改用户 ${target.username} 的敏感信息需要重新验证身份。`
          : '创建管理员账号需要重新验证身份。',
      })
      if (!proof) return
    }

    const headers = proof ? security.proofHeaders(proof) : undefined
    if (target) await api.put('/api/user/', payload, { headers })
    else await api.post('/api/user/', payload, { headers })

    toast.success(target ? '用户已更新' : '用户已创建')
    emit('saved')
    close()
  } catch (error) {
    toastFromError(error, '保存失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDrawer
    :model-value="modelValue"
    :title="title"
    :description="isUpdate ? '管理用户资料、分组与权限' : '创建新用户并分配初始角色'"
    width="620px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">加载中…</div>
    <div v-else class="space-y-5">
      <section class="space-y-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">基本信息</h3>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">用户名</label>
          <AppInput v-model="form.username" :disabled="isUpdate" placeholder="登录用户名" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">显示名称</label>
          <AppInput v-model="form.display_name" placeholder="留空则与用户名相同" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">{{ isUpdate ? '重置密码（留空保持不变）' : '初始密码' }}</label>
          <AppInput
            v-model="form.password"
            type="password"
            :placeholder="isUpdate ? '留空则保持不变（8–128 位）' : '请输入密码（8–128 位）'"
            autocomplete="new-password"
          />
          <PasswordStrengthHint :value="form.password" :quiet-when-empty="isUpdate" />
        </div>
        <div v-if="!isUpdate" class="space-y-1.5">
          <label class="text-xs font-medium">角色</label>
          <AppSelect v-model="form.role" :options="roleOptions" />
          <p class="text-[11px] text-muted-foreground">不能直接创建超级管理员，可在创建后升级。</p>
        </div>
      </section>

      <template v-if="isUpdate">
        <section class="space-y-3">
          <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">分组与额度</h3>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">用户分组</label>
            <AppSelect v-model="form.group" :options="groupOptions" />
          </div>
          <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <p class="text-xs font-medium">可用额度</p>
              <p class="text-[11px] text-muted-foreground">
                {{ formatQuota(currentUser?.quota) }} · 已用 {{ formatQuota(currentUser?.used_quota) }}
              </p>
            </div>
            <AppButton size="sm" variant="outline" @click="quotaDialogOpen = true">
              <KeyRound class="size-3.5" /> 调整额度
            </AppButton>
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">管理员备注</label>
            <AppTextarea v-model="form.remark" :rows="2" placeholder="仅管理员可见" />
          </div>
        </section>

        <section v-if="canManagePermissions && currentUser && currentUser.role >= 10 && permissionResources.length" class="space-y-3">
          <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">管理员权限</h3>
          <div class="space-y-2">
            <div
              v-for="resource in permissionResources"
              :key="resource.resource"
              class="rounded-lg border border-border p-3"
            >
              <p class="mb-2 text-xs font-medium">{{ resource.label_key }}</p>
              <label
                v-for="action in resource.actions"
                :key="action.action"
                class="flex cursor-pointer items-start gap-2 py-1 text-xs"
              >
                <input
                  type="checkbox"
                  class="mt-0.5 size-3.5 accent-primary"
                  :checked="hasPermission(resource.resource, action.action)"
                  @change="togglePermission(resource.resource, action.action, ($event.target as HTMLInputElement).checked)"
                />
                <span>
                  <span class="block">{{ action.label_key }}</span>
                  <span v-if="action.description_key" class="block text-[11px] text-muted-foreground">
                    {{ action.description_key }}
                  </span>
                </span>
              </label>
            </div>
          </div>
        </section>

        <p class="text-[11px] text-muted-foreground">
          当前角色：{{ roleLabel(currentUser?.role) }}。角色升降级请在用户列表操作菜单中处理。
        </p>

        <section class="space-y-3">
          <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">绑定信息</h3>
          <p class="text-[11px] text-muted-foreground">
            第三方账号绑定（只读，由用户在「安全与访问」中自行管理）
          </p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div v-for="field in BINDING_FIELDS" :key="field.key" class="space-y-1.5">
              <label class="text-[11px] text-muted-foreground">{{ field.label }}</label>
              <AppInput :model-value="bindingValue(field.key) || '-'" disabled size="sm" />
            </div>
          </div>
          <div class="space-y-1.5">
            <label class="text-[11px] text-muted-foreground">自定义 OAuth</label>
            <template v-if="customBindings.length">
              <div
                v-for="binding in customBindings"
                :key="binding.provider_id ?? binding.provider_name"
                class="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
              >
                <span class="truncate text-xs font-medium">{{ customBindingLabel(binding) }}</span>
                <span class="truncate text-[11px] text-muted-foreground">
                  {{ customBindingValue(binding) || '-' }}
                </span>
              </div>
            </template>
            <p v-else class="text-[11px] text-muted-foreground">暂无自定义 OAuth 绑定</p>
          </div>
        </section>
      </template>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" :disabled="loading" @click="save">保存</AppButton>
    </template>
  </AppDrawer>

  <UserQuotaDialog
    v-if="currentUser"
    v-model="quotaDialogOpen"
    :user="currentUser"
    @saved="emit('saved')"
  />
</template>
