<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  Pencil,
  Play,
  Plus,
  Trash2,
  Workflow,
} from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import RequestPluginConfigForm from '@/components/admin/plugins/RequestPluginConfigForm.vue'
import RequestPluginTryPanel from '@/components/admin/plugins/RequestPluginTryPanel.vue'
import {
  configDefaults,
  fromDraft,
  toDraft,
  type RequestPluginConfigDraft,
} from '@/components/admin/plugins/request-plugin-schema'
import {
  declaredPluginScope,
  pluginScopeNeedsReview,
  samePluginScope,
  type RequestPluginInstance,
  type RequestPluginScope,
  type TaskPluginOption,
} from '@/components/admin/plugins/types'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

interface ApiEnvelope<T> {
  success?: boolean
  message?: string
  data?: T
}

type InstanceScope = 'plugin' | 'all' | 'groups' | 'channels'
type ModelScope = 'all' | 'chosen'

const instances = ref<RequestPluginInstance[]>([])
const plugins = ref<TaskPluginOption[]>([])
const groups = ref<string[]>([])
const models = ref<string[]>([])
const loading = ref(false)
const saving = ref(false)

const editorOpen = ref(false)
const editingId = ref<string | null>(null)
const deleteOpen = ref(false)
const deleteTarget = ref<RequestPluginInstance | null>(null)
const dryRunOpen = ref(false)
const dryRunning = ref(false)
const dryRunResult = ref('')

const pluginKey = ref('')
const instanceName = ref('')
const renaming = ref(false)
const instanceEnabled = ref(true)
const scope = ref<InstanceScope>('all')
const selectedGroups = ref<string[]>([])
const selectedModels = ref<string[]>([])
const modelScope = ref<ModelScope>('all')
const draft = ref<RequestPluginConfigDraft>({})
const showAllErrors = ref(false)
const editorError = ref('')

const transformPlugins = computed(() => plugins.value.filter((plugin) => plugin.transform !== false))
const pluginName = computed(() => {
  const map = new Map(plugins.value.map((plugin) => [plugin.key, localizedName(plugin)]))
  return (key: string) => map.get(key) ?? key
})
const plugin = computed(() => plugins.value.find((item) => item.key === pluginKey.value))
const pluginMissing = computed(() => Boolean(pluginKey.value) && !plugin.value)
const declaredScope = computed(() => declaredPluginScope(plugin.value))
const savedScope = computed<RequestPluginScope | null>(() =>
  instances.value.find((item) => item.id === editingId.value)?.plugin_scope ?? null
)
const confirmedScope = computed(() => declaredScope.value ?? savedScope.value)
const scopeChanged = computed(() =>
  savedScope.value !== null && declaredScope.value !== null && !samePluginScope(savedScope.value, declaredScope.value)
)
const followsPlugin = computed(() => scope.value === 'plugin' && confirmedScope.value !== null)
const scopeOptions = computed(() => (confirmedScope.value ? (['plugin', 'all', 'groups', 'channels'] as const) : (['all', 'groups', 'channels'] as const)))
const groupsMissing = computed(() => scope.value === 'groups' && selectedGroups.value.length === 0)
const modelsMissing = computed(() => !followsPlugin.value && modelScope.value === 'chosen' && selectedModels.value.length === 0)
const parsed = computed(() => fromDraft(plugin.value?.configSchema, draft.value))
const editorInstance = computed<RequestPluginInstance | null>(() => {
  if (!pluginKey.value || Object.keys(parsed.value.errors).length) return null
  const base: RequestPluginInstance = {
    id: editingId.value ?? '',
    name: instanceName.value.trim() || plugin.value?.name || pluginKey.value,
    plugin: pluginKey.value,
    enabled: instanceEnabled.value,
    global: scope.value === 'all',
    groups: scope.value === 'groups' ? [...selectedGroups.value] : [],
    models: modelScope.value === 'chosen' ? [...selectedModels.value] : [],
    config: parsed.value.config,
  }
  if (!followsPlugin.value || !confirmedScope.value) return base
  return {
    ...base,
    global: false,
    groups: [],
    models: [],
    plugin_scope: confirmedScope.value,
  }
})

const instanceCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const instance of instances.value) {
    counts[instance.plugin] = (counts[instance.plugin] ?? 0) + 1
  }
  return counts
})

function localizedName(plugin: TaskPluginOption): string {
  return plugin.name
}

function scopeLabel(instance: RequestPluginInstance) {
  if (instance.plugin_scope) return '插件建议范围'
  if (instance.global) return '所有请求'
  if (instance.groups.length) return instance.groups.join(', ')
  return '仅渠道绑定'
}

function scopeSummaryText(scopeValue: RequestPluginScope) {
  const channelText = scopeValue.channel_types.length
    ? scopeValue.channel_types.map((type) => `#${type}`).join(', ')
    : '所有渠道'
  const modelText = scopeValue.models.length ? scopeValue.models.join(', ') : '所有模型'
  return `渠道：${channelText}；模型：${modelText}`
}

function resetEditor() {
  pluginKey.value = ''
  instanceName.value = ''
  renaming.value = false
  instanceEnabled.value = true
  scope.value = 'all'
  selectedGroups.value = []
  selectedModels.value = []
  modelScope.value = 'all'
  draft.value = {}
  showAllErrors.value = false
  editorError.value = ''
}

function pickPlugin(key: string) {
  const next = plugins.value.find((item) => item.key === key)
  pluginKey.value = key
  instanceName.value = next ? localizedName(next) : key
  scope.value = declaredPluginScope(next) ? 'plugin' : 'all'
  draft.value = toDraft(next?.configSchema, configDefaults(next?.configSchema))
  showAllErrors.value = false
}

function openCreate() {
  resetEditor()
  editingId.value = null
  editorOpen.value = true
}

function openEdit(instance: RequestPluginInstance) {
  resetEditor()
  editingId.value = instance.id
  pluginKey.value = instance.plugin
  instanceName.value = instance.name
  instanceEnabled.value = instance.enabled
  if (instance.plugin_scope) scope.value = 'plugin'
  else if (instance.global) scope.value = 'all'
  else scope.value = instance.groups.length ? 'groups' : 'channels'
  selectedGroups.value = [...(instance.groups ?? [])]
  selectedModels.value = [...(instance.models ?? [])]
  modelScope.value = selectedModels.value.length ? 'chosen' : 'all'
  const nextPlugin = plugins.value.find((item) => item.key === instance.plugin)
  draft.value = toDraft(nextPlugin?.configSchema, instance.config ?? {})
  editorOpen.value = true
}

function finishRename() {
  renaming.value = false
  if (!instanceName.value.trim()) instanceName.value = localizedName(plugin.value ?? { key: pluginKey.value, name: pluginKey.value })
}

function parseGroups(payload: unknown): string[] {
  if (Array.isArray(payload)) return payload.map(String)
  if (payload && typeof payload === 'object') {
    return Object.keys(payload as Record<string, unknown>).filter((key) => key !== 'auto')
  }
  return []
}

async function load() {
  loading.value = true
  try {
    const [instancesRes, pluginsRes, groupsRes, modelsRes] = await Promise.allSettled([
      api.get<ApiEnvelope<{ instances?: RequestPluginInstance[] | null }>>('/api/request_plugin/instances'),
      api.get<ApiEnvelope<TaskPluginOption[]>>('/api/task_plugin_options'),
      api.get<ApiEnvelope<unknown>>('/api/user/self/groups'),
      api.get<ApiEnvelope<string[]>>('/api/channel/models_enabled'),
    ])

    if (instancesRes.status === 'fulfilled') instances.value = instancesRes.value.data?.instances ?? []
    if (pluginsRes.status === 'fulfilled') plugins.value = Array.isArray(pluginsRes.value.data) ? pluginsRes.value.data : []
    if (groupsRes.status === 'fulfilled') groups.value = parseGroups(groupsRes.value.data)
    if (modelsRes.status === 'fulfilled' && Array.isArray(modelsRes.value.data)) models.value = modelsRes.value.data
    if (!dryForm.model && models.value.length) dryForm.model = models.value[0]
  } catch (error) {
    toastFromError(error, '加载请求处理配置失败')
  } finally {
    loading.value = false
  }
}

async function saveList(next: RequestPluginInstance[], message?: string) {
  saving.value = true
  try {
    const res = await api.put<ApiEnvelope<{ instances?: RequestPluginInstance[] | null }>>(
      '/api/request_plugin/instances',
      { instances: next }
    )
    const saved = res.data?.instances
    instances.value = Array.isArray(saved) ? saved : next
    if (message) toast.success(message)
    return true
  } catch (error) {
    toastFromError(error, '保存请求处理配置失败')
    return false
  } finally {
    saving.value = false
  }
}

async function saveEditor() {
  if (!pluginKey.value) {
    toast.error('请选择插件')
    return
  }
  if (Object.keys(parsed.value.errors).length) {
    showAllErrors.value = true
    toast.error('请修正插件配置中的错误')
    return
  }
  if (groupsMissing.value || modelsMissing.value) {
    showAllErrors.value = true
    toast.error(groupsMissing.value ? '请至少选择一个分组' : '请至少选择一个模型')
    return
  }
  const instance = editorInstance.value
  if (!instance) return
  const index = instances.value.findIndex((item) => item.id === instance.id)
  const next = [...instances.value]
  if (index < 0) next.push(instance)
  else next[index] = instance
  if (await saveList(next, index < 0 ? '已添加请求处理实例' : '已保存请求处理实例')) {
    editorOpen.value = false
  }
}

async function toggleInstance(instance: RequestPluginInstance, enabled: boolean) {
  await saveList(
    instances.value.map((item) => (item.id === instance.id ? { ...item, enabled } : item)),
    enabled ? '已启用实例' : '已禁用实例'
  )
}

async function move(index: number, offset: -1 | 1) {
  const target = index + offset
  if (target < 0 || target >= instances.value.length) return
  const next = [...instances.value]
  ;[next[index], next[target]] = [next[target], next[index]]
  await saveList(next)
}

function openDelete(instance: RequestPluginInstance) {
  deleteTarget.value = instance
  deleteOpen.value = true
}

function closeDelete() {
  deleteOpen.value = false
  deleteTarget.value = null
}

async function confirmDelete() {
  if (!deleteTarget.value) return
  const ok = await saveList(
    instances.value.filter((item) => item.id !== deleteTarget.value?.id),
    '已删除实例'
  )
  if (ok) closeDelete()
}

const dryForm = reactive({
  format: 'openai',
  model: '',
  group: '',
  body: '{\n  "model": "gpt-4o-mini",\n  "messages": [{ "role": "user", "content": "你好" }]\n}',
})

watch(() => dryForm.format, (format) => {
  const presets: Record<string, string> = {
    openai: 'gpt-4o-mini',
    openai_responses: 'gpt-4.1-mini',
    claude: 'claude-sonnet-4-5',
    gemini: 'gemini-2.5-flash',
  }
  dryForm.model = presets[format] ?? ''
})

async function runDryRun() {
  let body: unknown
  try {
    body = JSON.parse(dryForm.body)
  } catch {
    toast.error('请求体不是合法 JSON')
    return
  }
  dryRunning.value = true
  dryRunResult.value = ''
  try {
    const res = await api.post<ApiEnvelope<unknown>>('/api/request_plugin/dry_run', {
      format: dryForm.format,
      model: dryForm.model,
      group: dryForm.group || undefined,
      body,
    })
    dryRunResult.value = JSON.stringify(res.data, null, 2)
    toast.success('试运行完成')
  } catch (error) {
    toastFromError(error, '试运行失败')
  } finally {
    dryRunning.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <PageHeader title="请求处理" description="请求到达模型前依次执行的插件实例" :icon="Workflow">
      <template #actions>
        <AppButton variant="outline" size="sm" :disabled="!instances.length" @click="dryRunOpen = true">
          <Play class="size-3.5" /> 试运行
        </AppButton>
        <AppButton size="sm" :disabled="saving" @click="openCreate">
          <Plus class="size-3.5" /> 新增实例
        </AppButton>
      </template>
    </PageHeader>

    <p class="text-sm text-muted-foreground">
      实例从上到下执行：先执行全局请求，再执行分组请求，最后执行渠道添加的实例。
    </p>

    <div class="card-surface overflow-hidden p-0">
      <div class="overflow-x-auto">
        <table class="w-full min-w-[960px] border-collapse text-sm">
          <thead>
            <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="w-28 px-4 py-2.5 text-left font-medium">顺序</th>
              <th class="px-4 py-2.5 text-left font-medium">名称</th>
              <th class="px-4 py-2.5 text-left font-medium">插件</th>
              <th class="px-4 py-2.5 text-left font-medium">作用范围</th>
              <th class="px-4 py-2.5 text-center font-medium">启用</th>
              <th class="px-4 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6" class="px-4 py-10 text-center text-xs text-muted-foreground">正在加载…</td>
            </tr>
            <tr v-for="(instance, index) in instances" :key="instance.id" class="border-t border-border/70 hover:bg-accent/40">
              <td class="px-4 py-3">
                <div class="flex items-center gap-1">
                  <span class="w-5 text-xs tabular-nums text-muted-foreground">{{ index + 1 }}</span>
                  <AppButton variant="ghost" size="icon" :disabled="index === 0 || saving" @click="move(index, -1)">
                    <ArrowUp class="size-3.5" />
                  </AppButton>
                  <AppButton variant="ghost" size="icon" :disabled="index === instances.length - 1 || saving" @click="move(index, 1)">
                    <ArrowDown class="size-3.5" />
                  </AppButton>
                </div>
              </td>
              <td class="px-4 py-3 font-medium">{{ instance.name }}</td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2">
                  <span>{{ pluginName(instance.plugin) }}</span>
                  <AppBadge v-if="!plugins.some((p) => p.key === instance.plugin)" variant="secondary">插件不可用</AppBadge>
                </div>
              </td>
              <td class="max-w-72 break-words whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                <template v-if="instance.plugin_scope">
                  <p>插件建议范围</p>
                  <p class="mt-0.5">{{ scopeSummaryText(instance.plugin_scope) }}</p>
                  <button
                    v-if="pluginScopeNeedsReview(instance, plugins.find((p) => p.key === instance.plugin))"
                    class="mt-1 inline-flex items-center gap-1 text-warning hover:underline"
                    @click="openEdit(instance)"
                  >
                    <AppBadge variant="warning">插件运行范围已改变</AppBadge> 复核
                  </button>
                </template>
                <template v-else>
                  <div>{{ scopeLabel(instance) }}</div>
                  <div v-if="instance.models?.length" class="mt-1 truncate">模型：{{ instance.models.join(', ') }}</div>
                </template>
              </td>
              <td class="px-4 py-3 text-center">
                <AppSwitch :model-value="instance.enabled" :disabled="saving" @update:model-value="(value) => toggleInstance(instance, value)" />
              </td>
              <td class="px-4 py-3 text-right">
                <div class="flex justify-end gap-1">
                  <AppButton variant="ghost" size="sm" @click="openEdit(instance)">编辑</AppButton>
                  <AppButton variant="ghost" size="sm" @click="openDelete(instance)">
                    <Trash2 class="size-3.5" /> 删除
                  </AppButton>
                </div>
              </td>
            </tr>
            <tr v-if="!loading && !instances.length">
              <td colspan="6" class="px-4 py-12 text-center">
                <p class="text-sm font-medium">暂无请求处理实例</p>
                <p class="mt-1 text-xs text-muted-foreground">新增一个实例，在请求到达模型前检查或修改请求。</p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 实例编辑器 -->
    <AppDialog
      :model-value="editorOpen"
      :title="editingId ? '编辑请求处理实例' : '新增请求处理实例'"
      size="lg"
      @update:model-value="editorOpen = $event"
    >
      <!-- 第一步：选择插件 -->
      <div v-if="!pluginKey" class="space-y-3">
        <p class="text-sm text-muted-foreground">选择一个请求处理插件开始，之后可随时调整设置。</p>
        <p v-if="!transformPlugins.length" class="py-10 text-center text-sm text-muted-foreground">未安装请求处理插件</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <button
            v-for="item in transformPlugins"
            :key="item.key"
            class="rounded-xl border border-border p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/40"
            @click="pickPlugin(item.key)"
          >
            <div class="flex items-start justify-between gap-2">
              <p class="truncate text-sm font-medium">{{ localizedName(item) }}</p>
              <AppBadge v-if="instanceCounts[item.key]" variant="outline">已添加 {{ instanceCounts[item.key] }}</AppBadge>
            </div>
            <p class="mt-1 line-clamp-2 text-xs text-muted-foreground">
              {{ typeof item.description === 'string' ? item.description : (item.description?.zh ?? item.description?.en ?? '') }}
            </p>
            <p v-if="declaredPluginScope(item)" class="mt-2 text-[11px] text-primary">
              建议范围：{{ scopeSummaryText(declaredPluginScope(item)!) }}
            </p>
          </button>
        </div>
      </div>

      <!-- 第二步：配置实例 -->
      <div v-else class="space-y-5">
        <!-- 名称与重命名 -->
        <div class="flex items-center gap-2 border-b border-border pb-3">
          <AppInput
            v-if="renaming"
            v-model="instanceName"
            size="sm"
            class="max-w-sm text-base font-semibold"
            autofocus
            @keydown.enter="finishRename"
            @keydown="(event: KeyboardEvent) => { if (event.key === 'Escape') finishRename() }"
            @blur="finishRename"
          />
          <template v-else>
            <h3 class="truncate text-base font-semibold">{{ instanceName || pluginName(pluginKey) }}</h3>
            <AppButton variant="ghost" size="icon" :disabled="saving" title="重命名" @click="renaming = true">
              <Pencil class="size-3.5" />
            </AppButton>
          </template>
          <AppBadge v-if="pluginMissing" variant="secondary">插件不可用</AppBadge>
        </div>

        <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <div>
            <p class="text-sm font-medium">启用实例</p>
            <p class="text-xs text-muted-foreground">关闭后保留配置但不参与处理</p>
          </div>
          <AppSwitch v-model="instanceEnabled" />
        </div>

        <div v-if="!plugin" class="rounded-lg border border-border p-4 text-sm text-muted-foreground">
          该插件已停用或未安装，实例不会运行，但会保留配置。
        </div>

        <template v-else>
          <section class="space-y-2">
            <h4 class="text-xs font-medium text-muted-foreground">插件配置</h4>
            <RequestPluginConfigForm
              :schema="plugin.configSchema"
              :draft="draft"
              :errors="parsed.errors"
              :show-all-errors="showAllErrors"
              :disabled="saving"
              :models="models"
              @change="draft = $event"
            />
          </section>

          <section class="space-y-2.5">
            <h4 class="text-xs font-medium text-muted-foreground">运行范围</h4>
            <div class="grid gap-2 sm:grid-cols-2">
              <label
                v-for="option in scopeOptions"
                :key="option"
                class="flex cursor-pointer items-start gap-2 rounded-lg border border-border px-3 py-2 hover:bg-accent/40"
                :class="scope === option ? 'border-primary bg-primary/5' : ''"
              >
                <input v-model="scope" type="radio" name="scope" :value="option" class="mt-0.5 accent-primary" />
                <span class="min-w-0">
                  <span class="block text-sm font-medium">{{ { plugin: '插件建议范围', all: '所有请求', groups: '指定分组', channels: '仅渠道绑定' }[option] }}</span>
                  <span class="block text-[11px] text-muted-foreground">{{ { plugin: '插件声明的渠道与模型，包含新增项', all: '无论分组或渠道', groups: '仅所选分组的请求', channels: '渠道设置中添加后运行' }[option] }}</span>
                </span>
              </label>
            </div>

            <div v-if="followsPlugin && confirmedScope" class="space-y-2 rounded-lg border border-border p-3">
              <p v-if="scopeChanged" class="text-sm font-medium">插件运行范围已改变，保存将确认新的范围。</p>
              <p v-if="!declaredScope" class="text-sm font-medium">插件不再建议运行范围，该实例将不会运行，请选择其他范围。</p>
              <p class="text-xs text-muted-foreground">{{ scopeSummaryText(confirmedScope) }}</p>
            </div>

            <div v-if="scope === 'groups'" class="space-y-1.5">
              <p class="text-xs font-medium">分组（可多选）</p>
              <select v-model="selectedGroups" multiple class="h-28 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm">
                <option v-for="group in groups" :key="group" :value="group">{{ group }}</option>
              </select>
              <p v-if="showAllErrors && groupsMissing" class="text-[11px] text-destructive">请至少选择一个分组</p>
            </div>

            <div v-if="!followsPlugin" class="space-y-2">
              <div class="grid gap-2 sm:grid-cols-2">
                <label
                  v-for="option in (['all', 'chosen'] as const)"
                  :key="option"
                  class="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2"
                  :class="modelScope === option ? 'border-primary bg-primary/5' : ''"
                >
                  <input v-model="modelScope" type="radio" name="model-scope" :value="option" class="accent-primary" />
                  <span class="text-sm">{{ option === 'all' ? '所有模型' : '指定模型' }}</span>
                </label>
              </div>
              <div v-if="modelScope === 'chosen'" class="space-y-1.5">
                <p class="text-xs font-medium">模型（可多选，也可直接修改数组）</p>
                <select v-model="selectedModels" multiple class="h-28 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm">
                  <option v-for="model in [...new Set([...models, ...selectedModels])]" :key="model" :value="model">{{ model }}</option>
                </select>
                <p v-if="showAllErrors && modelsMissing" class="text-[11px] text-destructive">请至少选择一个模型</p>
              </div>
            </div>
          </section>

          <p v-if="editorError" class="whitespace-pre-wrap text-xs text-destructive">{{ editorError }}</p>

          <RequestPluginTryPanel :instance="editorInstance" :groups="groups" :disabled="saving || !editorInstance" />
        </template>
      </div>

      <template #footer>
        <AppButton v-if="pluginKey && !editingId" variant="ghost" :disabled="saving" @click="pluginKey = ''">选择其他插件</AppButton>
        <AppButton variant="outline" :disabled="saving" @click="editorOpen = false">取消</AppButton>
        <AppButton v-if="pluginKey" :loading="saving" @click="saveEditor">保存</AppButton>
      </template>
    </AppDialog>

    <!-- 全局试运行 -->
    <AppDialog v-model="dryRunOpen" title="试运行请求处理" size="lg" description="不发起真实模型调用，只展示插件处理后的请求。">
      <div class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-3">
          <label class="block">
            <span class="mb-1.5 block text-xs font-medium">格式</span>
            <select v-model="dryForm.format" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="openai">OpenAI</option>
              <option value="openai_responses">OpenAI Responses</option>
              <option value="claude">Claude</option>
              <option value="gemini">Gemini</option>
            </select>
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-medium">模型</span>
            <input v-model="dryForm.model" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-medium">分组</span>
            <input v-model="dryForm.group" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
        </div>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">请求体（JSON）</span>
          <textarea v-model="dryForm.body" rows="8" class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring/30" />
        </label>
        <div v-if="dryRunResult">
          <p class="mb-1.5 text-xs font-medium">运行结果</p>
          <pre class="max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">{{ dryRunResult }}</pre>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="dryRunOpen = false">关闭</AppButton>
        <AppButton :loading="dryRunning" @click="runDryRun">开始试运行</AppButton>
      </template>
    </AppDialog>

    <AppDialog :model-value="deleteOpen" title="删除请求处理实例" size="sm" @update:model-value="deleteOpen = $event">
      <p class="text-sm text-muted-foreground">删除后，该实例不再处理请求，包括渠道绑定的实例。</p>
      <template #footer>
        <AppButton variant="outline" @click="closeDelete">取消</AppButton>
        <AppButton variant="destructive" :loading="saving" @click="confirmDelete">删除</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
