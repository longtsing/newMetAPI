<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { copyText } from '@/lib/utils'
import { useSecurityStore } from '@/stores/security'

interface AccessTokenItem {
  id: number
  name: string
  token_ref: string
  token_hint: string
  scopes: string[]
  expires_at: number
  last_used_at: number
  last_used_ip: string
  created_at: number
}

interface LegacyToken {
  token_hint: string
  token_ref: string
  created_at: number | null
  last_used_at: number | null
  last_used_ip: string
  retire_at: number
}

interface PermissionResource {
  resource: string
  label_key: string
  actions: { action: string; label_key: string; description_key?: string }[]
}

interface AccessTokenCatalog {
  groups: { group: string; resources: PermissionResource[] }[]
  max_tokens: number
  default_expiry_days: number
}

const security = useSecurityStore()

const tokens = ref<AccessTokenItem[]>([])
const legacy = ref<LegacyToken | null>(null)
const catalog = ref<AccessTokenCatalog | null>(null)
const loading = ref(false)
const busy = ref(false)

const createOpen = ref(false)
const createdToken = ref('')
const createdOpen = ref(false)
const form = ref({ name: '', days: '30', scopes: [] as string[] })

const editOpen = ref(false)
const editing = ref<AccessTokenItem | null>(null)
const editName = ref('')
const editScopes = ref<string[]>([])

const allScopes = computed(() => {
  const result: { value: string; label: string; group: string }[] = []
  catalog.value?.groups.forEach((group) => {
    group.resources.forEach((resource) => {
      resource.actions.forEach((action) => {
        result.push({
          value: `${resource.resource}:${action.action}`,
          label: `${resource.label_key} · ${action.label_key}`,
          group: group.group,
        })
      })
    })
  })
  return result
})

async function load() {
  loading.value = true
  try {
    const [listRes, catalogRes] = await Promise.all([
      api.get<{ success: boolean; data?: { items: AccessTokenItem[]; legacy: LegacyToken | null } }>('/api/user/access_tokens'),
      api.get<{ success: boolean; data?: AccessTokenCatalog }>('/api/user/access_tokens/catalog'),
    ])
    tokens.value = listRes.data?.items ?? []
    legacy.value = listRes.data?.legacy ?? null
    catalog.value = catalogRes.data ?? null
  } catch (error) {
    toastFromError(error, '加载访问令牌失败')
  } finally {
    loading.value = false
  }
}

function openCreate() {
  form.value = { name: '', days: String(catalog.value?.default_expiry_days ?? 30), scopes: [] }
  createOpen.value = true
}

function toggleScope(scope: string) {
  const index = form.value.scopes.indexOf(scope)
  if (index >= 0) form.value.scopes.splice(index, 1)
  else form.value.scopes.push(scope)
}

async function create() {
  if (!form.value.name.trim()) {
    toast.error('请填写令牌名称')
    return
  }
  if (!form.value.scopes.length) {
    toast.error('请至少选择一个权限')
    return
  }
  busy.value = true
  try {
    const days = Number(form.value.days || 0)
    const expiresAt = days > 0 ? Math.floor(Date.now() / 1000) + days * 86400 : 0
    const proof = await security.requestProof({
      scope: 'access_token.generate',
      context: { scopes: form.value.scopes, expires_at: expiresAt },
      title: '验证创建访问令牌',
      description: '创建个人访问令牌需要重新验证身份。',
    })
    if (!proof) return
    const res = await api.post<{ success: boolean; data?: { token: string }; message?: string }>(
      '/api/user/access_tokens',
      { name: form.value.name.trim(), scopes: form.value.scopes, expires_at: expiresAt },
      { headers: security.proofHeaders(proof) }
    )
    createdToken.value = res.data?.token || ''
    if (!createdToken.value) throw new Error(res.message || '创建失败')
    createOpen.value = false
    createdOpen.value = true
    await load()
  } catch (error) {
    toastFromError(error, '创建失败')
  } finally {
    busy.value = false
  }
}

async function copyCreated() {
  if (await copyText(createdToken.value)) toast.success('令牌已复制')
  else toast.error('复制失败')
}

function openEdit(item: AccessTokenItem) {
  editing.value = item
  editName.value = item.name
  editScopes.value = [...(item.scopes ?? [])]
  editOpen.value = true
}

function toggleEditScope(scope: string) {
  const index = editScopes.value.indexOf(scope)
  if (index >= 0) editScopes.value.splice(index, 1)
  else editScopes.value.push(scope)
}

async function saveEdit() {
  const item = editing.value
  if (!item || !editName.value.trim()) return
  const original = [...(item.scopes ?? [])].sort().join(' ')
  const next = [...editScopes.value].sort().join(' ')
  const scopesChanged = original !== next
  if (scopesChanged && !editScopes.value.length) {
    toast.error('请至少选择一个权限')
    return
  }
  busy.value = true
  try {
    if (scopesChanged) {
      const proof = await security.requestProof({
        scope: 'access_token.update',
        context: { token_id: item.id, scopes: editScopes.value },
        title: '验证修改令牌权限',
        description: `修改「${item.name}」的权限范围需要重新验证身份。`,
      })
      if (!proof) return
      await api.patch(
        `/api/user/access_tokens/${item.id}`,
        { name: editName.value.trim(), scopes: editScopes.value },
        { headers: security.proofHeaders(proof) }
      )
    } else {
      await api.patch(`/api/user/access_tokens/${item.id}`, { name: editName.value.trim() })
    }
    toast.success(scopesChanged ? '令牌已更新' : '令牌已重命名')
    editOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '修改失败')
  } finally {
    busy.value = false
  }
}

async function revoke(item: AccessTokenItem) {
  if (!window.confirm(`确认撤销令牌「${item.name}」？撤销后立即失效。`)) return
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: 'access_token.revoke',
      context: { token_id: item.id },
      title: '验证撤销令牌',
      description: `撤销「${item.name}」需要重新验证身份。`,
    })
    if (!proof) return
    await api.delete(`/api/user/access_tokens/${item.id}`, undefined, { headers: security.proofHeaders(proof) })
    toast.success('令牌已撤销')
    await load()
  } catch (error) {
    toastFromError(error, '撤销失败')
  } finally {
    busy.value = false
  }
}

async function revokeLegacy() {
  if (!window.confirm('确认撤销旧版访问令牌？')) return
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: 'access_token.revoke',
      context: { legacy: true },
      title: '验证撤销旧版令牌',
      description: '撤销旧版访问令牌需要重新验证身份。',
    })
    if (!proof) return
    await api.delete('/api/user/access_tokens/legacy', undefined, { headers: security.proofHeaders(proof) })
    toast.success('旧版令牌已撤销')
    await load()
  } catch (error) {
    toastFromError(error, '撤销失败')
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <div>
        <p class="text-sm font-semibold">个人访问令牌</p>
        <p class="mt-1 text-xs text-muted-foreground">用于脚本与第三方应用访问控制台 API</p>
      </div>
      <AppButton size="sm" @click="openCreate">
        <Plus class="size-3.5" /> 新建令牌
      </AppButton>
    </div>

    <div v-if="loading" class="py-6 text-center text-xs text-muted-foreground">加载中…</div>
    <div v-else-if="!tokens.length && !legacy" class="rounded-lg border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground">
      暂无个人访问令牌
    </div>
    <div v-else class="divide-y divide-border rounded-lg border border-border">
      <div v-if="legacy" class="flex items-center justify-between gap-3 px-3 py-2.5">
        <div class="min-w-0">
          <p class="truncate text-xs font-medium">旧版访问令牌 · {{ legacy.token_hint }}</p>
          <p class="text-[11px] text-muted-foreground">创建于 {{ formatDateTime(legacy.created_at) }}</p>
        </div>
        <AppButton size="sm" variant="destructive" :loading="busy" @click="revokeLegacy">撤销</AppButton>
      </div>
      <div v-for="token in tokens" :key="token.id" class="space-y-2 px-3 py-3">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate text-xs font-medium">{{ token.name }}</p>
            <p class="font-mono text-[11px] text-muted-foreground">{{ token.token_hint }}</p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <AppButton variant="ghost" size="icon" title="重命名" @click="openEdit(token)">
              <Pencil class="size-3.5" />
            </AppButton>
            <AppButton variant="ghost" size="icon" title="撤销" @click="revoke(token)">
              <Trash2 class="size-3.5 text-destructive" />
            </AppButton>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <AppBadge v-for="scope in token.scopes.slice(0, 5)" :key="scope" variant="outline">{{ scope }}</AppBadge>
          <AppBadge v-if="token.scopes.length > 5" variant="outline">+{{ token.scopes.length - 5 }}</AppBadge>
        </div>
        <p class="text-[11px] text-muted-foreground">
          过期 {{ token.expires_at ? formatDateTime(token.expires_at) : '永不过期' }} ·
          最后使用 {{ token.last_used_at ? formatDateTime(token.last_used_at) : '从未' }}
        </p>
      </div>
    </div>

    <AppDialog v-model="createOpen" title="新建个人访问令牌" size="lg">
      <div class="space-y-4">
        <div class="space-y-1.5">
          <label class="text-xs font-medium">名称</label>
          <AppInput v-model="form.name" placeholder="例如：CI 脚本" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">有效期（天，0 表示永不过期）</label>
          <AppInput v-model="form.days" type="number" min="0" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">权限范围</label>
          <div class="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            <label v-for="scope in allScopes" :key="scope.value" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
              <input type="checkbox" class="size-3.5 accent-primary" :checked="form.scopes.includes(scope.value)" @change="toggleScope(scope.value)" />
              <span class="min-w-0 flex-1 truncate">{{ scope.label }}</span>
              <span class="font-mono text-[10px] text-muted-foreground">{{ scope.value }}</span>
            </label>
          </div>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="createOpen = false">取消</AppButton>
        <AppButton :loading="busy" @click="create">生成令牌</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="createdOpen" title="令牌已生成" description="请立即复制并妥善保存，之后无法再次查看完整令牌。">
      <div class="rounded-lg border border-border bg-muted/30 p-3">
        <p class="break-all font-mono text-xs">{{ createdToken }}</p>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="createdOpen = false">关闭</AppButton>
        <AppButton @click="copyCreated">
          <Copy class="size-3.5" /> 复制令牌
        </AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="editOpen" title="编辑令牌" size="lg">
      <div class="space-y-4">
        <div class="space-y-1.5">
          <label class="text-xs font-medium">名称</label>
          <AppInput v-model="editName" placeholder="令牌名称" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">权限范围</label>
          <div class="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            <label v-for="scope in allScopes" :key="scope.value" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
              <input type="checkbox" class="size-3.5 accent-primary" :checked="editScopes.includes(scope.value)" @change="toggleEditScope(scope.value)" />
              <span class="min-w-0 flex-1 truncate">{{ scope.label }}</span>
              <span class="font-mono text-[10px] text-muted-foreground">{{ scope.value }}</span>
            </label>
          </div>
        </div>
      </div>
      <template #footer>
        <span class="mr-auto text-[11px] text-muted-foreground">修改权限需要安全验证</span>
        <AppButton variant="outline" @click="editOpen = false">取消</AppButton>
        <AppButton :loading="busy" @click="saveEdit">保存</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
