<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ClipboardList, RotateCcw, Search, UserRound } from 'lucide-vue-next'

import LogDetailSection, { type LogDetailRow } from '@/components/logs/LogDetailSection.vue'
import LogUserInfoDialog from '@/components/logs/LogUserInfoDialog.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import DataTable, { type Column } from '@/components/ui/DataTable.vue'
import AppPagination from '@/components/ui/AppPagination.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import LogSectionTabs from '@/components/layout/LogSectionTabs.vue'
import { ApiError, api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

interface AuditLog {
  id?: number
  event_id: string
  user_id: number
  username: string
  actor_role?: number
  created_at: number
  category: string
  action: string
  token_ref: string
  auth_method?: string
  ip: string
  user_agent: string
  method: string
  route: string
  status: number
  success: boolean
  request_id: string
  content: string
  other: Record<string, unknown> | null
}

type JsonObject = Record<string, unknown>

const auth = useAuthStore()
const rows = ref<AuditLog[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const scope = ref<'all' | 'self'>(auth.isAdmin ? 'all' : 'self')
const accessRevoked = ref(false)
const loadError = ref(false)

/** 当前访问令牌指纹，用于「当前令牌 / 历史令牌」范围过滤 */
const currentTokenRef = ref('')
const tokenScope = ref<'all' | 'current' | 'historical'>('all')

const filters = reactive({
  success: '',
  category: '',
  username: '',
  token_ref: '',
  request_id: '',
  startTime: '',
  endTime: '',
})

const scopeTabs = [
  { key: 'all', label: '全部' },
  { key: 'self', label: '仅自己' },
]

const tokenScopeOptions = [
  { label: '全部令牌', value: 'all' },
  { label: '当前令牌', value: 'current' },
  { label: '历史令牌', value: 'historical' },
]

const categoryOptions = [
  { label: '全部分类', value: '' },
  { label: '登录', value: 'login' },
  { label: '账户安全', value: 'security' },
  { label: '操作审计', value: 'operation' },
  { label: '访问令牌', value: 'access_token' },
]

const resultOptions = [
  { label: '全部结果', value: '' },
  { label: '成功', value: 'true' },
  { label: '失败', value: 'false' },
]

const columns = computed<Column[]>(() => {
  const base: Column[] = [{ key: 'created_at', label: '时间', width: '160px' }]
  if (scope.value === 'all') {
    base.push({ key: 'username', label: '用户', width: '100px' })
  }
  base.push(
    { key: 'action', label: '事件', width: '220px' },
    { key: 'category', label: '分类', width: '110px', hideOnMobile: true },
    { key: 'ip', label: 'IP', width: '120px', hideOnMobile: true },
    { key: 'route', label: '路由', width: '220px', hideOnMobile: true },
    { key: 'status', label: 'HTTP', align: 'center', width: '70px', hideOnMobile: true },
    { key: 'success', label: '结果', align: 'center', width: '80px' },
    { key: 'actions', label: '详情', align: 'right', width: '70px', sticky: true }
  )
  return base
})

function timestamp(dateString: string, endOfDay = false): number | undefined {
  if (!dateString) return undefined
  const ms = new Date(dateString + (endOfDay ? 'T23:59:59' : 'T00:00:00')).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined
}

async function loadCurrentTokenRef() {
  try {
    const res = await api.get<{
      success?: boolean
      data?: { items?: Array<{ token_ref?: string }>; legacy?: { token_ref?: string } | null }
    }>('/api/user/access_tokens')
    const data = res?.data
    currentTokenRef.value = data?.items?.[0]?.token_ref || data?.legacy?.token_ref || ''
  } catch {
    currentTokenRef.value = ''
  }
}

const tokenScopeReady = computed(() => {
  if (tokenScope.value === 'current') return !!currentTokenRef.value
  if (tokenScope.value === 'historical') return true
  return true
})

async function load() {
  if (!tokenScopeReady.value) {
    rows.value = []
    total.value = 0
    return
  }
  loading.value = true
  loadError.value = false
  try {
    const path = scope.value === 'all' ? '/api/audit' : '/api/audit/self'
    const params: Record<string, string | number> = {
      p: page.value,
      page_size: pageSize.value,
    }
    if (filters.success) params.success = filters.success
    if (filters.category) params.category = filters.category
    if (filters.username && scope.value === 'all') params.username = filters.username
    if (filters.token_ref) params.token_ref = filters.token_ref
    if (tokenScope.value === 'current' && currentTokenRef.value) {
      params.token_ref = currentTokenRef.value
    } else if (tokenScope.value === 'historical' && currentTokenRef.value) {
      params.exclude_token_ref = currentTokenRef.value
    }
    if (filters.request_id) params.request_id = filters.request_id
    const start = timestamp(filters.startTime)
    const end = timestamp(filters.endTime, true)
    if (start) params.start_timestamp = start
    if (end) params.end_timestamp = end

    const res = await api.get<{
      success: boolean
      data?: { items: AuditLog[]; total: number; page: number; page_size: number }
    }>(path, params)
    rows.value = res.data?.items ?? []
    total.value = res.data?.total ?? rows.value.length
  } catch (error) {
    if (scope.value === 'all' && error instanceof ApiError && error.status === 403) {
      // 权限被撤销：降级到「仅自己」，并尝试刷新用户资料里的权限
      accessRevoked.value = true
      scope.value = 'self'
      toast.info('审计访问权限已变更，已切换为仅查看自己的记录')
      void auth.fetchSelf().catch(() => {})
      return
    }
    loadError.value = true
    toastFromError(error, '加载审计日志失败')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const categoryLabel = (value: string) =>
  categoryOptions.find((item) => item.value === value)?.label ?? value ?? '—'

const roleLabel = (value?: number) => {
  if (value === 100) return '超级管理员'
  if (value === 10 || value === 1) return '管理员'
  if (value === 0) return '用户'
  return value === undefined ? '—' : String(value)
}

function resetFilters() {
  filters.success = ''
  filters.category = ''
  filters.username = ''
  filters.token_ref = ''
  filters.request_id = ''
  filters.startTime = ''
  filters.endTime = ''
  tokenScope.value = 'all'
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

watch(scope, () => {
  page.value = 1
  void load()
})

watch(tokenScope, () => {
  page.value = 1
  void load()
})

// ---------------------------------------------------------------- 结构化详情
const detailOpen = ref(false)
const detail = ref<AuditLog | null>(null)
const userInfoOpen = ref(false)
const selectedUserId = ref<number | null>(null)

function openDetail(row: AuditLog) {
  detail.value = row
  detailOpen.value = true
}

function openUserInfo() {
  if (!detail.value?.user_id) {
    toast.info('该记录没有用户 ID')
    return
  }
  selectedUserId.value = detail.value.user_id
  userInfoOpen.value = true
}

function isObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function stringify(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const AUDIT_FIELD_LABELS: Record<string, string> = {
  status: '状态', role: '角色', changed_fields: '变更字段', changed: '状态变更',
  count: '数量', total: '总数', name: '名称', username: '用户名',
  target_user_id: '目标用户 ID', user_id: '用户 ID', id: 'ID', plan_id: '套餐 ID',
  plan_title: '套餐名称', from: '原值', to: '新值', action: '操作',
  method: '认证方式', key: '密钥', tag: '标签', group: '分组', models: '模型',
  type: '类型', base_url: 'Base URL', quota: '额度', admin_info: '操作管理员',
  audit_info: '请求', token_id: '令牌 ID', token_ref: '令牌标识',
  scopes: '权限', previous_scopes: '原权限', expires_at: '过期时间',
  required_scope: '所需权限', failure_reason: '失败原因', legacy: '旧版令牌',
  verification_method: '验证方式', provider_id: '提供商 ID',
  login_method: '登录方式', reason: '原因',
}

const detailMeta = computed<JsonObject>(() => (isObject(detail.value?.other) ? detail.value!.other as JsonObject : {}))

const detailFields = computed<LogDetailRow[]>(() => {
  const meta = detailMeta.value
  const op = isObject(meta.op) ? meta.op : {}
  const params = isObject(op.params) ? { ...op.params } : {}
  const rows: LogDetailRow[] = []

  for (const key of ['name', 'username', 'id']) delete params[key]

  for (const [key, value] of Object.entries(params)) {
    let display = stringify(value)
    if (key === 'role' && typeof value === 'number') display = roleLabel(value)
    if (key === 'expires_at' && typeof value === 'number') {
      display = value ? formatDateTime(value) : '永不过期'
    }
    if (key === 'failure_reason') {
      const reasons: Record<string, string> = {
        expired: '访问令牌已过期',
        scope_denied: '访问令牌缺少所需权限',
        route_undeclared: '访问令牌无法使用该功能',
        session_required: '该功能需要登录控制台',
      }
      display = reasons[display] || display
    }
    if (key === 'method' && ['session', 'access_token'].includes(display)) {
      display = display === 'session' ? '会话' : '访问令牌'
    }
    rows.push({
      label: AUDIT_FIELD_LABELS[key] ?? key,
      value: display,
      copy: display.length > 8,
      mono: key === 'id' || key === 'token_ref' || key === 'token_id',
    })
  }

  if (typeof meta.login_method === 'string' && params.method === undefined) {
    rows.push({ label: '登录方式', value: meta.login_method })
  }
  return rows
})

const detailOverview = computed<LogDetailRow[]>(() => {
  const d = detail.value
  if (!d) return []
  const meta = detailMeta.value
  const admin = isObject(meta.admin_info) ? meta.admin_info : {}
  const op = isObject(meta.op) ? meta.op : {}
  const params = isObject(op.params) ? op.params : {}
  const actorName = typeof admin.admin_username === 'string' ? admin.admin_username : d.username
  const actorId = admin.admin_id ?? d.user_id
  const actor = actorName ? `${actorName} (ID: ${actorId})` : `ID: ${actorId}`
  const authMethod = d.auth_method || (typeof admin.auth_method === 'string' ? admin.auth_method : '')
  const authLabel = authMethod === 'session' ? '会话' : authMethod === 'access_token' ? '访问令牌' : authMethod || '—'
  const targetName = (typeof params.name === 'string' ? params.name : '') || (typeof params.username === 'string' ? params.username : '')
  const targetId = params.id
  const target = targetName ? `${targetName}${targetId !== undefined ? ` (ID: ${targetId})` : ''}` : targetId !== undefined ? `ID: ${targetId}` : ''
  const rows: LogDetailRow[] = [
    { label: '时间', value: formatDateTime(d.created_at) },
    { label: '用户', value: actor },
    { label: '角色', value: roleLabel(d.actor_role ?? (typeof admin.admin_role === 'number' ? admin.admin_role : undefined)) },
    { label: '分类 / 动作', value: `${categoryLabel(d.category)} · ${d.action || '—'}` },
    { label: '认证方式', value: authLabel },
    { label: 'HTTP 状态', value: `${d.status || '—'} · ${d.success ? '成功' : '失败'}`, mono: true },
    { label: 'IP', value: d.ip || '—', copy: !!d.ip, mono: true },
    { label: '请求路由', value: `${d.method || ''} ${d.route || ''}`.trim() || '—', copy: true, mono: true },
    { label: '事件 ID', value: d.event_id || '—', copy: true, mono: true },
    { label: '请求 ID', value: d.request_id || '—', copy: true, mono: true },
  ]
  if (target) rows.push({ label: '目标对象', value: target, copy: true })
  return rows
})

const detailExtra = computed(() => {
  const meta = { ...detailMeta.value }
  for (const key of ['op', 'admin_info', 'audit_info', 'login_method', 'user_agent']) delete meta[key]
  return Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ''
})

async function copy(text: string, label: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${label}已复制`)
  } catch {
    toast.error('复制失败')
  }
}

onMounted(() => {
  void loadCurrentTokenRef()
  void load()
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="审计日志"
      description="记录登录、账户安全与管理员操作等安全事件"
      :icon="ClipboardList"
    >
      <template #actions>
        <AppTabs v-if="auth.isAdmin && !accessRevoked" v-model="scope" :items="scopeTabs" />
        <AppButton size="sm" variant="outline" @click="load">
          <RotateCcw class="size-3.5" /> 刷新
        </AppButton>
      </template>
    </PageHeader>

    <LogSectionTabs />

    <div v-if="accessRevoked" class="rounded-lg border border-border bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
      审计访问权限已变更，当前仅显示你自己的记录。
    </div>

    <div v-if="loadError" class="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
      <span class="flex-1">加载审计日志失败。</span>
      <AppButton variant="outline" size="sm" @click="load">重试</AppButton>
    </div>

    <div class="card-surface p-0">
      <div class="flex flex-wrap items-end gap-3 border-b border-border px-4 py-3">
        <div class="w-32 space-y-1">
          <label class="text-[11px] text-muted-foreground">结果</label>
          <AppSelect v-model="filters.success" :options="resultOptions" size="sm" />
        </div>
        <div class="w-36 space-y-1">
          <label class="text-[11px] text-muted-foreground">分类</label>
          <AppSelect v-model="filters.category" :options="categoryOptions" size="sm" />
        </div>
        <div class="w-36 space-y-1">
          <label class="text-[11px] text-muted-foreground">令牌范围</label>
          <AppSelect v-model="tokenScope" :options="tokenScopeOptions" size="sm" />
        </div>
        <div v-if="scope === 'all'" class="w-32 space-y-1">
          <label class="text-[11px] text-muted-foreground">用户名</label>
          <AppInput v-model="filters.username" placeholder="用户名" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">令牌标识</label>
          <AppInput v-model="filters.token_ref" placeholder="token_ref" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">请求 ID</label>
          <AppInput v-model="filters.request_id" placeholder="request_id" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">开始日期</label>
          <AppInput v-model="filters.startTime" type="date" />
        </div>
        <div class="w-40 space-y-1">
          <label class="text-[11px] text-muted-foreground">结束日期</label>
          <AppInput v-model="filters.endTime" type="date" />
        </div>
        <AppButton size="sm" @click="() => { page = 1; load() }">
          <Search class="size-3.5" /> 查询
        </AppButton>
        <AppButton size="sm" variant="ghost" @click="resetFilters">重置</AppButton>
      </div>
      <p v-if="tokenScope === 'current' && !currentTokenRef" class="border-b border-border px-4 py-2 text-xs text-muted-foreground">
        未找到当前访问令牌标识，无法按当前令牌筛选。请先在「安全设置」中创建访问令牌。
      </p>

      <div class="px-2 pb-2 sm:px-3">
        <DataTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="event_id"
          empty-title="暂无审计记录"
          min-width="1100px"
        >
          <template #cell-created_at="{ row }">
            <span class="whitespace-nowrap font-mono text-xs text-muted-foreground">
              {{ formatDateTime(row.created_at) }}
            </span>
          </template>
          <template #cell-username="{ row }">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ row.username || '—' }}</p>
              <p class="truncate text-[11px] text-muted-foreground">#{{ row.user_id }}</p>
            </div>
          </template>
          <template #cell-action="{ row }">
            <div class="min-w-0">
              <p class="truncate font-mono text-xs font-medium">{{ row.action || '—' }}</p>
              <p class="truncate text-[11px] text-muted-foreground" :title="row.content">
                {{ row.content || '—' }}
              </p>
            </div>
          </template>
          <template #cell-category="{ row }">
            <AppBadge variant="outline">{{ categoryLabel(row.category) }}</AppBadge>
          </template>
          <template #cell-ip="{ row }">
            <span class="font-mono text-xs text-muted-foreground">{{ row.ip || '—' }}</span>
          </template>
          <template #cell-route="{ row }">
            <span class="block truncate font-mono text-xs text-muted-foreground" :title="`${row.method} ${row.route}`">
              {{ row.method }} {{ row.route || '—' }}
            </span>
          </template>
          <template #cell-status="{ row }">
            <span class="font-mono text-xs tabular-nums">{{ row.status || '—' }}</span>
          </template>
          <template #cell-success="{ row }">
            <AppBadge :variant="row.success ? 'success' : 'danger'">
              {{ row.success ? '成功' : '失败' }}
            </AppBadge>
          </template>
          <template #cell-actions="{ row }">
            <AppButton variant="ghost" size="sm" @click="openDetail(row as AuditLog)">查看</AppButton>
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

    <AppDialog v-model="detailOpen" title="审计事件详情" size="lg">
      <template v-if="detail">
        <div class="space-y-3">
          <LogDetailSection label="概览" :rows="detailOverview" />

          <LogDetailSection
            v-if="detailFields.length"
            label="操作字段"
            :rows="detailFields"
          />

          <div v-if="detail.content" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold">事件内容</p>
              <AppButton variant="ghost" size="sm" @click="copy(detail.content, '内容')">复制</AppButton>
            </div>
            <pre class="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs whitespace-pre-wrap break-all">{{ detail.content }}</pre>
          </div>

          <div v-if="detail.user_agent" class="space-y-1.5">
            <p class="text-xs font-semibold">客户端</p>
            <p class="break-all text-xs text-muted-foreground">{{ detail.user_agent }}</p>
          </div>

          <div v-if="detailExtra" class="space-y-1.5">
            <p class="text-xs font-semibold">附加信息</p>
            <pre class="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-[11px] whitespace-pre-wrap break-all">{{ detailExtra }}</pre>
          </div>

          <div class="flex flex-wrap gap-2">
            <AppButton variant="outline" size="sm" @click="openUserInfo">
              <UserRound class="size-3.5" /> 用户信息
            </AppButton>
            <AppButton variant="outline" size="sm" @click="copy(detail.event_id, '事件 ID')">
              复制事件 ID
            </AppButton>
            <AppButton variant="outline" size="sm" @click="copy(detail.request_id, '请求 ID')">
              复制请求 ID
            </AppButton>
          </div>
        </div>
      </template>
    </AppDialog>

    <LogUserInfoDialog v-model="userInfoOpen" :user-id="selectedUserId" />
  </div>
</template>
