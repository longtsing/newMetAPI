<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  CreditCard,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldOff,
  Trash2,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-vue-next'

import UserBindingDialog from '@/components/users/UserBindingDialog.vue'
import UserMutateDrawer from '@/components/users/UserMutateDrawer.vue'
import UserQuotaDialog from '@/components/users/UserQuotaDialog.vue'
import UserSubscriptionsDialog from '@/components/users/UserSubscriptionsDialog.vue'
import type { PermissionCatalog, UserDetail } from '@/types/user'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppDropdown from '@/components/ui/AppDropdown.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { formatDate, formatNumber, formatQuota, roleLabel } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'

type UserRow = UserDetail

const auth = useAuthStore()
const security = useSecurityStore()

const rows = ref<UserRow[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const roleFilter = ref('')
const groupFilter = ref('')
const sortKey = ref('id')
const sortOrder = ref<'asc' | 'desc'>('desc')

const groups = ref<string[]>([])
const catalog = ref<PermissionCatalog | null>(null)

const drawerOpen = ref(false)
const editingUser = ref<UserRow | null>(null)
const bindingUser = ref<UserRow | null>(null)
const subscriptionsUser = ref<UserRow | null>(null)
const quotaUser = ref<UserRow | null>(null)
const quotaOpen = ref(false)

const deleteOpen = ref(false)
const deleting = ref<UserRow | null>(null)
const removing = ref(false)
const busy = ref('')

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '已启用', value: '1' },
  { label: '已禁用', value: '2' },
  { label: '已删除', value: '-1' },
]

const roleOptions = [
  { label: '全部角色', value: '' },
  { label: '普通用户', value: '1' },
  { label: '管理员', value: '10' },
  { label: '超级管理员', value: '100' },
]

const groupOptions = computed(() => [
  { label: '全部分组', value: '' },
  ...(groups.value.length ? groups.value : ['default']).map((group) => ({ label: group, value: group })),
])

const sortable = ['id', 'username', 'quota', 'group', 'created_at', 'last_login_at']

const columns: Column[] = [
  { key: 'id', label: 'ID', width: '80px' },
  { key: 'username', label: '用户', width: '200px' },
  { key: 'status', label: '状态', align: 'center', width: '90px' },
  { key: 'quota', label: '可用额度', align: 'right', width: '120px' },
  { key: 'used_quota', label: '已用额度', align: 'right', width: '120px', hideOnMobile: true },
  { key: 'group', label: '分组', width: '100px', hideOnMobile: true },
  { key: 'role', label: '角色', width: '110px', hideOnMobile: true },
  { key: 'invite_info', label: '邀请', width: '150px', hideOnMobile: true },
  { key: 'created_at', label: '注册时间', width: '130px', hideOnMobile: true },
  { key: 'actions', label: '操作', align: 'right', width: '110px', sticky: true },
]

const isDeleted = (row: UserRow) => row.DeletedAt != null
const isRoot = (row: UserRow) => row.role >= 100

async function load() {
  loading.value = true
  try {
    const params = {
      p: page.value,
      page_size: pageSize.value,
      sort_by: sortKey.value,
      sort_order: sortOrder.value,
    }
    const hasFilter = !!(keyword.value.trim() || statusFilter.value || roleFilter.value || groupFilter.value)
    const res = hasFilter
      ? await api.get<{ success: boolean; data?: UserRow[] | { items: UserRow[]; total: number } }>(
          '/api/user/search',
          {
            ...params,
            keyword: keyword.value.trim() || undefined,
            status: statusFilter.value || undefined,
            role: roleFilter.value || undefined,
            group: groupFilter.value || undefined,
          }
        )
      : await api.get<{ success: boolean; data?: UserRow[] | { items: UserRow[]; total: number } }>(
          '/api/user/',
          params
        )

    const payload = res.data
    if (Array.isArray(payload)) {
      rows.value = payload
      total.value = payload.length
    } else {
      rows.value = payload?.items ?? []
      total.value = payload?.total ?? rows.value.length
    }
  } catch (error) {
    toastFromError(error, '加载用户失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  try {
    const [groupsRes, catalogRes] = await Promise.all([
      api.get<{ success: boolean; data?: string[] }>('/api/group/'),
      api.get<{ success: boolean; data?: PermissionCatalog }>('/api/authz/catalog').catch(() => ({ data: undefined })),
    ])
    if (groupsRes.data?.length) groups.value = groupsRes.data
    catalog.value = catalogRes.data ?? null
  } catch {
    // 分组获取失败时保留默认值
  }
}

let searchTimer: number | undefined
watch(keyword, () => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 500)
})

function resetFilters() {
  keyword.value = ''
  statusFilter.value = ''
  roleFilter.value = ''
  groupFilter.value = ''
  page.value = 1
  void load()
}

function changePage(next: number) {
  page.value = next
  void load()
}

function changePageSize(next: number) {
  pageSize.value = next
  page.value = 1
  void load()
}

function changeSort(key: string) {
  if (sortKey.value === key) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else {
    sortKey.value = key
    sortOrder.value = 'asc'
  }
  page.value = 1
  void load()
}

function openCreate() {
  editingUser.value = null
  drawerOpen.value = true
}

function openEdit(row: UserRow) {
  editingUser.value = row
  drawerOpen.value = true
}

function openQuota(row: UserRow) {
  quotaUser.value = row
  quotaOpen.value = true
}

function onSaved() {
  void load()
}

async function manage(row: UserRow, action: 'enable' | 'disable' | 'promote' | 'demote') {
  busy.value = `${row.id}-${action}`
  try {
    const proof = await security.requestProof({
      scope: 'admin.user.manage',
      context: { user_id: row.id, action },
      title: '验证管理员身份',
      description: `对 ${row.username} 执行「${actionLabel(action)}」需要重新验证身份。`,
    })
    if (!proof) return

    await api.post(
      '/api/user/manage',
      { id: row.id, action },
      { headers: security.proofHeaders(proof) }
    )
    toast.success(`已${actionLabel(action)} ${row.username}`)
    await load()
  } catch (error) {
    toastFromError(error, '操作失败')
  } finally {
    busy.value = ''
  }
}

function actionLabel(action: 'enable' | 'disable' | 'promote' | 'demote') {
  return { enable: '启用', disable: '禁用', promote: '升级', demote: '降级' }[action]
}

const credentialTarget = ref<{ row: UserRow; kind: 'passkey' | '2fa' } | null>(null)
const credentialOpen = ref(false)

function requestResetCredential(row: UserRow, kind: 'passkey' | '2fa') {
  if (isRoot(row)) return
  credentialTarget.value = { row, kind }
  credentialOpen.value = true
}

async function confirmResetCredential() {
  const target = credentialTarget.value
  if (!target) return
  const { row, kind } = target
  const label = kind === 'passkey' ? 'Passkey' : '两步验证'
  // 先关闭确认框，避免与二次验证弹窗的遮罩叠加。
  credentialOpen.value = false
  credentialTarget.value = null
  busy.value = `${row.id}-${kind}`
  try {
    const proof = await security.requestProof({
      scope: kind === 'passkey' ? 'admin.user.passkey.reset' : 'admin.user.2fa.disable',
      context: { user_id: row.id },
      title: `验证重置${label}`,
      description: `重置 ${row.username} 的 ${label} 需要重新验证身份。`,
    })
    if (!proof) return
    const path = kind === 'passkey' ? `/api/user/${row.id}/reset_passkey` : `/api/user/${row.id}/2fa`
    await api.delete(path, undefined, { headers: security.proofHeaders(proof) })
    toast.success(`${label} 已重置`)
  } catch (error) {
    toastFromError(error, '重置失败')
  } finally {
    busy.value = ''
  }
}

function confirmDelete(row: UserRow) {
  deleting.value = row
  deleteOpen.value = true
}

async function remove() {
  if (!deleting.value) return
  removing.value = true
  // 先关闭确认框，避免与二次验证弹窗叠加导致点击被遮罩拦截。
  deleteOpen.value = false
  try {
    const proof = await security.requestProof({
      scope: 'admin.user.delete',
      context: { user_id: deleting.value.id },
      title: '验证删除操作',
      description: `删除用户 ${deleting.value.username} 需要重新验证身份。`,
    })
    if (!proof) return
    await api.delete(`/api/user/${deleting.value.id}/`, undefined, {
      headers: security.proofHeaders(proof),
    })
    toast.success('用户已删除')
    await load()
  } catch (error) {
    toastFromError(error, '删除失败')
  } finally {
    removing.value = false
  }
}

onMounted(() => {
  void load()
  if (auth.isAdmin) void loadOptions()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="用户管理" description="查看并管理全站用户、角色、额度与权限" :icon="Users">
      <template #actions>
        <AppButton size="sm" variant="outline" @click="resetFilters">重置筛选</AppButton>
        <AppButton v-if="auth.isAdmin" size="sm" @click="openCreate">
          <Plus class="size-3.5" /> 新建用户
        </AppButton>
      </template>
    </PageHeader>

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div class="relative w-full sm:w-56">
          <Search class="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <AppInput v-model="keyword" size="sm" class="pl-8" placeholder="搜索用户名 / 昵称 / 邮箱" />
        </div>
        <AppSelect v-model="statusFilter" :options="statusOptions" size="sm" class="w-28" @update:model-value="page = 1; load()" />
        <AppSelect v-model="roleFilter" :options="roleOptions" size="sm" class="w-28" @update:model-value="page = 1; load()" />
        <AppSelect v-model="groupFilter" :options="groupOptions" size="sm" class="w-28" @update:model-value="page = 1; load()" />
        <p class="ml-auto text-xs text-muted-foreground">共 {{ total }} 人</p>
      </div>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          empty-title="没有匹配的用户"
          min-width="1120px"
          :sortable="sortable"
          :sort-key="sortKey"
          :sort-order="sortOrder"
          @sort="changeSort"
        >
          <template #cell-id="{ row }">
            <span class="font-mono text-xs text-muted-foreground">#{{ (row as UserRow).id }}</span>
          </template>

          <template #cell-username="{ row }">
            <div class="min-w-0">
              <p class="flex items-center gap-1.5 truncate text-sm font-medium">
                <span class="truncate">{{ (row as UserRow).display_name || (row as UserRow).username }}</span>
                <AppBadge
                  v-if="(row as UserRow).remark"
                  variant="outline"
                  class="shrink-0"
                  :title="(row as UserRow).remark"
                >
                  {{ (row as UserRow).remark }}
                </AppBadge>
              </p>
              <p class="truncate text-[11px] text-muted-foreground">
                {{ (row as UserRow).username }} · {{ (row as UserRow).email || '未绑定邮箱' }}
              </p>
            </div>
          </template>

          <template #cell-status="{ row }">
            <div class="flex items-center justify-center gap-2" :title="(row as UserRow).request_count ? `请求 ${formatNumber((row as UserRow).request_count)} 次` : ''">
              <AppBadge v-if="isDeleted(row as UserRow)" variant="secondary">已删除</AppBadge>
              <AppBadge v-else :variant="(row as UserRow).status === 1 ? 'success' : 'warning'" dot>
                {{ (row as UserRow).status === 1 ? '启用' : '禁用' }}
              </AppBadge>
              <AppSwitch
                v-if="auth.isAdmin && !isDeleted(row as UserRow)"
                :model-value="(row as UserRow).status === 1"
                :disabled="busy.startsWith(`${(row as UserRow).id}-`) || isRoot(row as UserRow)"
                @update:model-value="manage(row as UserRow, (row as UserRow).status === 1 ? 'disable' : 'enable')"
              />
            </div>
          </template>

          <template #cell-quota="{ row }">
            <span class="font-medium tabular-nums">{{ formatQuota((row as UserRow).quota) }}</span>
          </template>

          <template #cell-used_quota="{ row }">
            <span class="tabular-nums text-muted-foreground">{{ formatQuota((row as UserRow).used_quota) }}</span>
          </template>

          <template #cell-group="{ row }">
            <AppBadge variant="outline">{{ (row as UserRow).group || 'default' }}</AppBadge>
          </template>

          <template #cell-role="{ row }">
            <AppBadge :variant="(row as UserRow).role >= 100 ? 'danger' : (row as UserRow).role >= 10 ? 'info' : 'outline'">
              {{ roleLabel((row as UserRow).role) }}
            </AppBadge>
          </template>

          <template #cell-invite_info="{ row }">
            <div class="text-[11px] text-muted-foreground">
              <p v-if="(row as UserRow).aff_count || (row as UserRow).aff_quota">
                邀请 {{ formatNumber((row as UserRow).aff_count) }} 人 · 收益 {{ formatQuota((row as UserRow).aff_quota) }}
              </p>
              <p v-if="(row as UserRow).inviter_id">邀请人 #{{ (row as UserRow).inviter_id }}</p>
              <p v-if="!(row as UserRow).aff_count && !(row as UserRow).aff_quota && !(row as UserRow).inviter_id">—</p>
            </div>
          </template>

          <template #cell-created_at="{ row }">
            <div class="text-[11px] text-muted-foreground">
              <p>{{ formatDate((row as UserRow).created_at) }}</p>
              <p v-if="(row as UserRow).last_login_at">登录 {{ formatDate((row as UserRow).last_login_at) }}</p>
            </div>
          </template>

          <template #cell-actions="{ row }">
            <AppDropdown v-if="auth.isAdmin && !isDeleted(row as UserRow)">
              <template #trigger>
                <AppButton variant="ghost" size="icon" title="管理用户">
                  <MoreHorizontal class="size-4" />
                </AppButton>
              </template>
              <template #content>
                <div class="flex flex-col gap-0.5">
                  <button class="menu-item" @click="openEdit(row as UserRow)">
                    <Pencil class="size-3.5" /> 编辑资料
                  </button>
                  <button
                    v-if="(row as UserRow).status !== 1"
                    class="menu-item"
                    @click="manage(row as UserRow, 'enable')"
                  >
                    <UserPlus class="size-3.5" /> 启用
                  </button>
                  <button
                    v-if="(row as UserRow).status === 1 && !isRoot(row as UserRow)"
                    class="menu-item"
                    @click="manage(row as UserRow, 'disable')"
                  >
                    <UserMinus class="size-3.5" /> 禁用
                  </button>
                  <button
                    v-if="(row as UserRow).role < 10"
                    class="menu-item"
                    @click="manage(row as UserRow, 'promote')"
                  >
                    <UserCog class="size-3.5" /> 升级为管理员
                  </button>
                  <button
                    v-if="(row as UserRow).role >= 10 && !isRoot(row as UserRow)"
                    class="menu-item"
                    @click="manage(row as UserRow, 'demote')"
                  >
                    <ShieldOff class="size-3.5" /> 降级为普通用户
                  </button>
                  <button class="menu-item" @click="openQuota(row as UserRow)">
                    <CreditCard class="size-3.5" /> 调整额度
                  </button>
                  <div class="my-1 border-t border-border" />
                  <button class="menu-item" @click="bindingUser = row as UserRow">
                    <KeyRound class="size-3.5" /> 管理账号绑定
                  </button>
                  <button class="menu-item" @click="subscriptionsUser = row as UserRow">
                    <UserCog class="size-3.5" /> 管理订阅
                  </button>
                  <div class="my-1 border-t border-border" />
                  <button
                    class="menu-item"
                    :disabled="isRoot(row as UserRow)"
                    @click="requestResetCredential(row as UserRow, 'passkey')"
                  >
                    <RotateCcw class="size-3.5" /> 重置 Passkey
                  </button>
                  <button
                    class="menu-item"
                    :disabled="isRoot(row as UserRow)"
                    @click="requestResetCredential(row as UserRow, '2fa')"
                  >
                    <RotateCcw class="size-3.5" /> 重置两步验证
                  </button>
                  <button
                    class="menu-item text-destructive"
                    :disabled="isRoot(row as UserRow)"
                    @click="confirmDelete(row as UserRow)"
                  >
                    <Trash2 class="size-3.5" /> 删除用户
                  </button>
                </div>
              </template>
            </AppDropdown>
            <span v-else-if="!auth.isAdmin" class="text-[11px] text-muted-foreground">—</span>
            <AppBadge v-else variant="secondary">已删除</AppBadge>
          </template>
        </DataTable>
      </div>

      <div class="border-t border-border px-4 py-2">
        <AppPagination
          :page="page"
          :page-size="pageSize"
          :total="total"
          @update:page="changePage"
          @update:page-size="changePageSize"
        />
      </div>
    </div>

    <UserMutateDrawer
      v-model="drawerOpen"
      :user="editingUser"
      :groups="groups"
      :catalog="catalog"
      :can-manage-permissions="auth.isRoot"
      @saved="onSaved"
    />

    <UserBindingDialog
      v-if="bindingUser"
      :model-value="true"
      :user="bindingUser"
      @update:model-value="bindingUser = null"
    />

    <UserSubscriptionsDialog
      v-if="subscriptionsUser"
      :model-value="true"
      :user="subscriptionsUser"
      @update:model-value="subscriptionsUser = null"
    />

    <UserQuotaDialog v-if="quotaUser" v-model="quotaOpen" :user="quotaUser" @saved="onSaved" />

    <AppDialog
      v-model="credentialOpen"
      :title="credentialTarget?.kind === 'passkey' ? '重置 Passkey' : '重置两步验证'"
      description="重置后该用户需要重新设置才能继续使用该登录方式。"
      size="sm"
    >
      <p class="text-sm">
        确认重置 <span class="font-medium">{{ credentialTarget?.row.username }}</span> 的
        {{ credentialTarget?.kind === 'passkey' ? 'Passkey' : '两步验证' }}？
      </p>
      <template #footer>
        <AppButton variant="outline" @click="credentialOpen = false">取消</AppButton>
        <AppButton @click="confirmResetCredential">确认重置</AppButton>
      </template>
    </AppDialog>

    <AppDialog v-model="deleteOpen" title="删除用户" description="删除后该账号及其密钥将立即失效。">
      <p class="text-sm">确认删除用户 <span class="font-medium">{{ deleting?.username }}</span> 吗？</p>
      <template #footer>
        <AppButton variant="outline" @click="deleteOpen = false">取消</AppButton>
        <AppButton variant="destructive" :loading="removing" @click="remove">确认删除</AppButton>
      </template>
    </AppDialog>
  </div>
</template>

<style scoped>
.menu-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.4rem 0.55rem;
  font-size: 0.75rem;
  text-align: left;
  color: var(--muted-foreground);
  transition: background-color 0.15s, color 0.15s;
}
.menu-item:hover {
  background: var(--accent);
  color: var(--accent-foreground);
}
.menu-item.text-destructive {
  color: var(--destructive);
}
.menu-item:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.menu-item:disabled:hover {
  background: transparent;
  color: var(--muted-foreground);
}
</style>
