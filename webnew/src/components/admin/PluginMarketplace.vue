<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Download, RefreshCw, ListRestart, TriangleAlert, X } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import PluginCodeLookup, { type PluginCodeMatch } from './plugins/PluginCodeLookup.vue'
import PluginDocumentPreview from './plugins/PluginDocumentPreview.vue'
import PluginIcon from './plugins/PluginIcon.vue'
import SourceDiff from './plugins/SourceDiff.vue'
import {
  deriveInstallState,
  fetchFromPluginSite,
  fetchMarketplaceIndex,
  findMarketplaceVersion,
  getMarketplaceUpdates,
  indexHasIntegrityHashes,
  marketplaceSourceKind,
  resolvePluginSourceUrl,
  sha256Hex,
  type InstallState,
  type MarketplaceIndex,
  type MarketplaceIndexVersion,
  type MarketplacePlugin,
  type MarketplaceSource,
  type MarketplaceUpdate,
} from './plugins/marketplace'
import { fetchPluginIconDataUri } from './plugins/plugin-icon'
import { api, ApiError, type ApiResponse } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

const emits = defineEmits<{ (event: 'installed'): void }>()

type InstalledPlugin = {
  meta: { key: string; version: string }
  source: string
  enabled: boolean
  source_hash: string
  factory_meta?: { version: string }
}

type InstallTarget = {
  source: MarketplaceSource
  plugin: MarketplacePlugin
  version: MarketplaceIndexVersion
  installState: InstallState
}

const group = ref<'official' | 'community'>('official')
const groupTabs = [
  { key: 'official', label: '官方插件' },
  { key: 'community', label: '社区插件' },
]
const kind = ref('')
const kindTabs = [
  { key: '', label: '全部' },
  { key: 'task', label: '任务' },
  { key: 'provider', label: '服务商' },
  { key: 'transform', label: '请求处理' },
]
const selectedSourceUrl = ref('')
const sources = ref<MarketplaceSource[]>([])
const indexes = ref<Record<string, MarketplaceIndex>>({})
const installed = ref<InstalledPlugin[]>([])
const loading = ref(false)
const fetchingIndex = ref(false)
const indexError = ref('')
const installing = ref('')
const codeMatch = ref<PluginCodeMatch | null>(null)
const installTarget = ref<InstallTarget | null>(null)
const updateSelection = ref<{ source: MarketplaceSource; updates: MarketplaceUpdate[] } | null>(null)
const updating = ref(false)

/** 安装预览：目标源码、sidecar 图标与已安装版本源码（用于差异对比）。 */
const installTab = ref('details')
const installSource = ref('')
const installSourceLoading = ref(false)
const installSourceError = ref('')
const installIcon = ref('')
const installedSource = ref('')
/** 市场卡片图标，按 key 缓存 data URI。 */
const cardIcons = ref<Record<string, string>>({})

const officialSources = computed(() => sources.value.filter((s) => marketplaceSourceKind(s.index_url) === 'official'))
const communitySources = computed(() => sources.value.filter((s) => marketplaceSourceKind(s.index_url) !== 'official'))
const communitySource = computed(() => communitySources.value.find((s) => marketplaceSourceKind(s.index_url) === 'community'))

const groupSources = computed(() => (group.value === 'official' ? officialSources.value : communitySources.value))
const selectedSource = computed(() =>
  groupSources.value.find((s) => s.index_url === selectedSourceUrl.value) ?? groupSources.value[0] ?? null
)
const sourceOptions = computed(() =>
  groupSources.value.map((s) => ({ label: s.name, value: s.index_url }))
)
const sourceChoice = computed(() => selectedSource.value?.index_url ?? '')

function selectSource(choice: string | number) {
  selectedSourceUrl.value = String(choice)
}
const index = computed(() => (selectedSource.value ? indexes.value[selectedSource.value.index_url] : undefined))
const sourceKind = computed(() => (selectedSource.value ? marketplaceSourceKind(selectedSource.value.index_url) : undefined))
const missingHashes = computed(() => (index.value ? !indexHasIntegrityHashes(index.value) : false))
const canLookUpCode = computed(() => officialSources.value.length > 0 || Boolean(communitySource.value))

const updates = computed(() => (index.value ? getMarketplaceUpdates(index.value, installed.value) : []))
const updateCount = computed(() => updates.value.filter((item) => !item.skip).length)

const plugins = computed(() => {
  const list = index.value?.plugins ?? []
  if (!kind.value) return list
  return list.filter((plugin) => {
    if (kind.value === 'task') return plugin.task !== false
    if (kind.value === 'provider') return plugin.provider === true
    if (kind.value === 'transform') return plugin.transform === true
    return true
  })
})

const recommendedPlugins = computed(() => {
  if (sourceKind.value === 'third_party') return []
  return plugins.value.filter((plugin) => plugin.recommended)
})
const otherPlugins = computed(() => plugins.value.filter((plugin) => !plugin.recommended))
const showGroups = computed(() => recommendedPlugins.value.length > 0 && otherPlugins.value.length > 0)

function descriptionText(plugin: MarketplacePlugin): string {
  if (!plugin.description) return ''
  if (typeof plugin.description === 'string') return plugin.description
  return plugin.description.zh ?? plugin.description.en ?? ''
}

function installLabel(plugin: MarketplacePlugin): string {
  const state = deriveInstallState(plugin, installed.value)
  if (state.status === 'not_installed') return '安装'
  if (state.status === 'up_to_date') return '已安装'
  if (state.status === 'upgradable') return '可更新'
  return '本地版本'
}

function installVariant(plugin: MarketplacePlugin): 'primary' | 'outline' | 'secondary' {
  const state = deriveInstallState(plugin, installed.value)
  if (state.status === 'not_installed') return 'primary'
  if (state.status === 'upgradable') return 'primary'
  return 'outline'
}

/** 拉取市场卡片声明的 sidecar 图标；失败时保持文字头像。 */
async function loadCardIcons() {
  const source = selectedSource.value
  const indexData = index.value
  if (!source || !indexData) return
  const candidates = indexData.plugins
    .filter((plugin) => plugin.iconFile && !cardIcons.value[plugin.key])
    .slice(0, 30)
  if (!candidates.length) return
  await Promise.allSettled(
    candidates.map(async (plugin) => {
      const iconFile = plugin.iconFile!
      const url = resolvePluginSourceUrl(source.index_url, iconFile.path)
      if (!url) return
      const data = await fetchPluginIconDataUri(url, { sha256: iconFile.sha256 })
      if (data) cardIcons.value = { ...cardIcons.value, [plugin.key]: data }
    })
  )
}

/** 安装前下载目标源码与图标，并提供与已安装版本的差异对比。 */
async function loadInstallPreview(target: InstallTarget) {
  installSource.value = ''
  installSourceError.value = ''
  installIcon.value = ''
  installedSource.value = ''
  const url = resolvePluginSourceUrl(target.source.index_url, target.version.path)
  if (!url) {
    installSourceError.value = '插件源码地址无效或跨站'
    return
  }
  installSourceLoading.value = true
  try {
    const iconFile = target.plugin.iconFile
    const iconUrl = iconFile ? resolvePluginSourceUrl(target.source.index_url, iconFile.path) : null
    const [sourceResponse, icon] = await Promise.all([
      fetchFromPluginSite(url, { cache: 'no-cache' }),
      iconUrl ? fetchPluginIconDataUri(iconUrl, { sha256: iconFile?.sha256 }) : Promise.resolve(null),
    ])
    if (!sourceResponse.ok) throw new Error(`下载失败：HTTP ${sourceResponse.status}`)
    const text = await sourceResponse.text()
    if (text.length > 8 * 1024 * 1024) throw new Error('插件源码超过 8MiB 限制')
    const digest = await sha256Hex(text)
    if (target.version.sha256 && digest && digest.toLowerCase() !== target.version.sha256.toLowerCase()) {
      throw new Error('源码哈希校验失败')
    }
    installSource.value = text
    installIcon.value = icon ?? cardIcons.value[target.plugin.key] ?? ''
    if (target.installState.status !== 'not_installed') {
      try {
        const res = await api.get<ApiResponse<{ source?: string }>>(
          `/api/plugin/task/${encodeURIComponent(target.plugin.key)}?version=${encodeURIComponent(target.installState.installedVersion)}`
        )
        installedSource.value = res.data?.source ?? ''
      } catch {
        installedSource.value = ''
      }
    }
  } catch (error) {
    installSourceError.value = error instanceof Error ? error.message : '加载源码失败'
  } finally {
    installSourceLoading.value = false
  }
}

function openInstall(plugin: MarketplacePlugin, version?: MarketplaceIndexVersion) {
  if (!selectedSource.value) return
  const targetVersion = version ?? findMarketplaceVersion(plugin, plugin.latest)
  if (!targetVersion) {
    toast.error('该版本无法下载')
    return
  }
  const target: InstallTarget = {
    source: selectedSource.value,
    plugin,
    version: targetVersion,
    installState: deriveInstallState(plugin, installed.value),
  }
  installTarget.value = target
  installTab.value = 'details'
  void loadInstallPreview(target)
}

async function installOne(
  target: InstallTarget,
  remark?: string,
  prefetched?: { source?: string; icon?: string }
): Promise<boolean> {
  const url = resolvePluginSourceUrl(target.source.index_url, target.version.path)
  if (!url) {
    toast.error('插件源码地址无效或跨站，已拒绝安装')
    return false
  }
  try {
    let source = prefetched?.source
    if (source === undefined) {
      const response = await fetchFromPluginSite(url, { cache: 'no-cache' })
      if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}`)
      source = await response.text()
      if (source.length > 8 * 1024 * 1024) throw new Error('插件源码超过 8MiB 限制')
    }
    const digest = await sha256Hex(source)
    if (target.version.sha256 && digest && digest.toLowerCase() !== target.version.sha256.toLowerCase()) {
      throw new Error('源码哈希校验失败，已拒绝安装')
    }
    const detail = await api.post<{
      success?: boolean
      message?: string
      data?: { plugin?: { active?: boolean }; meta?: { key?: string; version?: string } }
    }>('/api/plugin/task', {
      source,
      sourceSha256: target.version.sha256 || digest,
      enabled: true,
      remark: remark ?? `${target.source.name} · v${target.version.version}`,
      marketplaceIndexUrl: target.source.index_url,
      icon: prefetched?.icon || undefined,
    })
    const key = detail.data?.meta?.key ?? target.plugin.key
    const version = detail.data?.meta?.version ?? target.version.version
    if (detail.data?.plugin?.active === false) {
      await api.post(`/api/plugin/task/${encodeURIComponent(key)}/activate`, { version })
    }
    return true
  } catch (error) {
    if (error instanceof ApiError) toast.error(error.message)
    else toastFromError(error, '安装插件失败')
    return false
  }
}

async function confirmInstall() {
  const target = installTarget.value
  if (!target) return
  installing.value = target.plugin.key
  const prefetched = installSource.value
    ? { source: installSource.value, icon: installIcon.value }
    : undefined
  const ok = await installOne(target, undefined, prefetched)
  installing.value = ''
  if (ok) {
    installTarget.value = null
    toast.success(`${target.plugin.name || target.plugin.key} 已安装`)
    await loadInstalled()
    emits('installed')
  }
}

async function confirmBatchUpdate() {
  const selection = updateSelection.value
  if (!selection) return
  const targets = selection.updates.filter((item) => !item.skip)
  if (!targets.length) {
    updateSelection.value = null
    return
  }
  updating.value = true
  let succeeded = 0
  for (const item of targets) {
    const iconFile = item.plugin.iconFile
    const iconUrl = iconFile ? resolvePluginSourceUrl(selection.source.index_url, iconFile.path) : null
    const icon = iconUrl ? await fetchPluginIconDataUri(iconUrl, { sha256: iconFile?.sha256 }) : null
    const ok = await installOne(
      {
        source: selection.source,
        plugin: item.plugin,
        version: item.target,
        installState: deriveInstallState(item.plugin, installed.value),
      },
      `批量更新 · v${item.target.version}`,
      { icon: icon ?? undefined }
    )
    if (ok) succeeded++
  }
  updating.value = false
  updateSelection.value = null
  toast.success(`已更新 ${succeeded}/${targets.length} 个插件`)
  await loadInstalled()
  emits('installed')
}

async function loadInstalled() {
  try {
    const res = await api.get<ApiResponse<InstalledPlugin[]>>('/api/plugin/task')
    installed.value = res.data ?? []
  } catch {
    installed.value = []
  }
}

async function fetchIndex(source: MarketplaceSource) {
  fetchingIndex.value = true
  indexError.value = ''
  try {
    indexes.value = { ...indexes.value, [source.index_url]: await fetchMarketplaceIndex(source.index_url) }
    void loadCardIcons()
  } catch (error) {
    indexError.value = error instanceof Error ? error.message : '加载索引失败'
  } finally {
    fetchingIndex.value = false
  }
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: MarketplaceSource[] }>('/api/plugin/task/marketplace/sources')
    sources.value = res.data ?? []
    selectedSourceUrl.value = ''
    await loadInstalled()
    const source = selectedSource.value
    if (source) await fetchIndex(source)
    else indexes.value = {}
  } catch (error) {
    toastFromError(error, '加载插件市场失败')
  } finally {
    loading.value = false
  }
}

watch(group, () => {
  selectedSourceUrl.value = ''
  const source = selectedSource.value
  if (source && !indexes.value[source.index_url]) void fetchIndex(source)
})

watch(selectedSourceUrl, (url) => {
  const source = groupSources.value.find((s) => s.index_url === url)
  if (source && !indexes.value[source.index_url]) void fetchIndex(source)
})

function onCodeResult(match: PluginCodeMatch | null) {
  codeMatch.value = match
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div class="flex flex-wrap items-center gap-3">
        <AppTabs v-model="group" :items="groupTabs" />
        <AppTabs v-model="kind" :items="kindTabs" />
      </div>
      <PluginCodeLookup
        v-if="canLookUpCode"
        :official-sources="officialSources"
        :community-source="communitySource"
        @result="onCodeResult"
      />
    </div>

    <div class="flex items-center justify-between gap-3">
      <div>
        <h3 class="text-sm font-semibold">
          {{ index?.name || selectedSource?.name || '插件市场' }}
          <AppBadge v-if="sourceKind === 'third_party'" variant="danger" class="ml-1">第三方 · 风险自负</AppBadge>
          <AppBadge v-if="missingHashes" variant="danger" class="ml-1">无完整性校验</AppBadge>
        </h3>
        <p class="mt-1 text-xs text-muted-foreground">从已配置的市场源浏览并安装插件，安装前校验源码哈希。</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div v-if="sourceOptions.length" class="w-40">
          <AppSelect
            :model-value="sourceChoice"
            :options="sourceOptions"
            placeholder="选择源"
            size="sm"
            @update:model-value="selectSource"
          />
        </div>
        <AppButton size="sm" variant="outline" :loading="loading || fetchingIndex" @click="selectedSource ? fetchIndex(selectedSource) : load()">
          <RefreshCw class="size-3.5" /> 刷新
        </AppButton>
        <AppButton v-if="updates.length" size="sm" :variant="updateCount ? 'primary' : 'outline'" @click="updateSelection = { source: selectedSource!, updates }">
          <ListRestart class="size-3.5" /> {{ updateCount ? `批量更新 (${updateCount})` : `已跳过 (${updates.length})` }}
        </AppButton>
      </div>
    </div>

    <p v-if="group === 'community' && groupSources.length" class="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
      <TriangleAlert class="mt-0.5 size-3.5 shrink-0" />
      社区插件由作者发布与维护，安装前请检查源码。
    </p>
    <p v-if="indexError" class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
      无法加载该源：{{ indexError }}
    </p>

    <!-- 代码查询结果 -->
    <div v-if="codeMatch" class="space-y-2 rounded-xl border border-border p-3">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm font-semibold">
          代码 {{ codeMatch.code }} 的查询结果
          <AppBadge variant="outline" class="ml-1">{{ marketplaceSourceKind(codeMatch.source.index_url) === 'official' ? '官方' : '社区' }}</AppBadge>
        </p>
        <AppButton variant="ghost" size="sm" @click="codeMatch = null"><X class="size-3.5" /> 清除</AppButton>
      </div>
      <div class="rounded-lg border border-border p-3">
        <div class="flex items-start justify-between gap-2">
          <div class="flex min-w-0 items-start gap-2">
            <PluginIcon
              :plugin-key="codeMatch.plugin.key"
              :name="codeMatch.plugin.name"
              :icon="codeMatch.plugin.icon"
              :icon-src="cardIcons[codeMatch.plugin.key]"
              :size="28"
            />
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ codeMatch.plugin.name }}</p>
              <p class="truncate font-mono text-[11px] text-muted-foreground">{{ codeMatch.plugin.key }}</p>
            </div>
          </div>
          <AppBadge v-if="codeMatch.plugin.recommended" variant="success">推荐</AppBadge>
        </div>
        <p class="mt-2 line-clamp-2 text-xs text-muted-foreground">{{ descriptionText(codeMatch.plugin) || '暂无描述' }}</p>
        <div class="mt-3 flex justify-end">
          <AppButton size="sm" :variant="installVariant(codeMatch.plugin)" @click="openInstall(codeMatch.plugin)">
            {{ installLabel(codeMatch.plugin) }}
          </AppButton>
        </div>
      </div>
    </div>

    <template v-if="index">
      <div v-if="showGroups">
        <div v-if="recommendedPlugins.length" class="mb-2">
          <h4 class="mb-2 text-xs font-medium">推荐</h4>
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <div v-for="plugin in recommendedPlugins" :key="plugin.key" class="rounded-xl border border-border p-4">
              <div class="flex items-start justify-between gap-2">
                <div class="flex min-w-0 items-start gap-2">
                  <PluginIcon
                    :plugin-key="plugin.key"
                    :name="plugin.name"
                    :icon="plugin.icon"
                    :icon-src="cardIcons[plugin.key]"
                    :size="28"
                  />
                  <div class="min-w-0">
                    <p class="truncate text-sm font-semibold">{{ plugin.name }}</p>
                    <p class="truncate font-mono text-[11px] text-muted-foreground">{{ plugin.key }}</p>
                  </div>
                </div>
                <AppBadge variant="success">推荐</AppBadge>
              </div>
              <p class="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{{ descriptionText(plugin) || '暂无描述' }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <AppBadge variant="outline">v{{ plugin.latest }}</AppBadge>
                <span v-if="plugin.installs30d">近 30 天 {{ plugin.installs30d }} 次安装</span>
              </div>
              <div class="mt-4 flex justify-end">
                <AppButton size="sm" :variant="installVariant(plugin)" :loading="installing === plugin.key" @click="openInstall(plugin)">
                  <Download class="size-3.5" /> {{ installLabel(plugin) }}
                </AppButton>
              </div>
            </div>
          </div>
        </div>
        <div v-if="otherPlugins.length">
          <h4 class="mb-2 text-xs font-medium">更多插件</h4>
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <div v-for="plugin in otherPlugins" :key="plugin.key" class="rounded-xl border border-border p-4">
              <div class="flex items-start justify-between gap-2">
                <div class="flex min-w-0 items-start gap-2">
                  <PluginIcon
                    :plugin-key="plugin.key"
                    :name="plugin.name"
                    :icon="plugin.icon"
                    :icon-src="cardIcons[plugin.key]"
                    :size="28"
                  />
                  <div class="min-w-0">
                    <p class="truncate text-sm font-semibold">{{ plugin.name }}</p>
                    <p class="truncate font-mono text-[11px] text-muted-foreground">{{ plugin.key }}</p>
                  </div>
                </div>
                <AppBadge v-if="plugin.code" variant="outline" class="font-mono">{{ plugin.code }}</AppBadge>
              </div>
              <p class="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{{ descriptionText(plugin) || '暂无描述' }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <AppBadge variant="outline">v{{ plugin.latest }}</AppBadge>
                <span>{{ sources.find((s) => s.index_url === selectedSource?.index_url)?.name }}</span>
              </div>
              <div class="mt-4 flex justify-end">
                <AppButton size="sm" :variant="installVariant(plugin)" :loading="installing === plugin.key" @click="openInstall(plugin)">
                  <Download class="size-3.5" /> {{ installLabel(plugin) }}
                </AppButton>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div v-else-if="plugins.length" class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div v-for="plugin in plugins" :key="plugin.key" class="rounded-xl border border-border p-4">
          <div class="flex items-start justify-between gap-2">
            <div class="flex min-w-0 items-start gap-2">
              <PluginIcon
                :plugin-key="plugin.key"
                :name="plugin.name"
                :icon="plugin.icon"
                :icon-src="cardIcons[plugin.key]"
                :size="28"
              />
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold">{{ plugin.name }}</p>
                <p class="truncate font-mono text-[11px] text-muted-foreground">{{ plugin.key }}</p>
              </div>
            </div>
            <AppBadge v-if="plugin.recommended" variant="success">推荐</AppBadge>
            <AppBadge v-else-if="plugin.code" variant="outline" class="font-mono">{{ plugin.code }}</AppBadge>
          </div>
          <p class="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{{ descriptionText(plugin) || '暂无描述' }}</p>
          <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <AppBadge variant="outline">v{{ plugin.latest }}</AppBadge>
            <span v-if="plugin.installs30d">近 30 天 {{ plugin.installs30d }} 次安装</span>
          </div>
          <div class="mt-4 flex justify-end">
            <AppButton size="sm" :variant="installVariant(plugin)" :loading="installing === plugin.key" @click="openInstall(plugin)">
              <Download class="size-3.5" /> {{ installLabel(plugin) }}
            </AppButton>
          </div>
        </div>
      </div>
      <p v-else class="py-8 text-center text-xs text-muted-foreground">
        {{ index.plugins.length ? '该源暂无此类型的插件' : '该源暂无可安装的插件' }}
      </p>
    </template>

    <p v-else-if="!loading && !fetchingIndex && !indexError" class="py-8 text-center text-xs text-muted-foreground">
      请先在下方配置市场源，或在上方切换官方 / 社区分组。
    </p>

    <!-- 安装确认 -->
    <AppDialog :model-value="installTarget !== null" title="安装插件" size="lg" @update:model-value="installTarget = null">
      <div v-if="installTarget" class="space-y-3">
        <div class="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
          <PluginIcon
            :plugin-key="installTarget.plugin.key"
            :name="installTarget.plugin.name"
            :icon="installTarget.plugin.icon"
            :icon-src="installIcon || cardIcons[installTarget.plugin.key]"
            :size="32"
          />
          <div class="min-w-0">
            <p class="truncate font-medium">{{ installTarget.plugin.name }}</p>
            <p class="truncate text-xs text-muted-foreground">{{ installTarget.plugin.key }} · v{{ installTarget.version.version }}</p>
          </div>
        </div>

        <AppTabs
          v-model="installTab"
          :items="[
            { key: 'details', label: '插件详情' },
            ...(installTarget.installState.status !== 'not_installed' ? [{ key: 'diff', label: '版本差异' }] : []),
            { key: 'source', label: '完整源码' },
            { key: 'changelog', label: '更新日志' },
          ]"
        />

        <div v-if="installTab === 'details'" class="space-y-3">
          <p v-if="installSourceLoading" class="py-6 text-center text-xs text-muted-foreground">正在获取插件源码…</p>
          <p v-if="installSourceError" class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{{ installSourceError }}</p>
          <PluginDocumentPreview
            v-if="installTab === 'details'"
            :index-url="installTarget.source.index_url"
            :plugin="installTarget.plugin"
            :version="installTarget.version.version"
            kind="README"
          />
          <div v-if="sourceKind === 'third_party' || missingHashes" class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <p class="flex items-center gap-1 font-medium"><TriangleAlert class="size-3.5" /> 第三方来源风险提示</p>
            <p v-if="sourceKind === 'third_party'" class="mt-1">该源为第三方添加，不由平台维护，请自行判断可信度。</p>
            <p v-if="missingHashes" class="mt-1">该索引未提供全部版本的 sha256，无法校验源码完整性。</p>
          </div>
          <div v-if="installTarget.version.allowedHosts?.length" class="text-xs text-muted-foreground">
            声明可访问的主机：{{ installTarget.version.allowedHosts.join('、') }}
          </div>
          <div v-if="installTarget.version.auth" class="text-xs text-warning">
            该插件声明了鉴权配置：{{ installTarget.version.auth }}
          </div>
          <div v-if="installTarget.installState.status === 'upgradable'" class="text-xs text-muted-foreground">
            当前已安装 v{{ installTarget.installState.installedVersion }}，将更新至 v{{ installTarget.installState.latestVersion }}。
          </div>
          <p class="text-xs text-muted-foreground">安装时会校验源码哈希，并拒绝跨站源码地址。</p>
        </div>

        <div v-else-if="installTab === 'diff'" class="space-y-2">
          <p v-if="installSourceLoading" class="py-6 text-center text-xs text-muted-foreground">加载中…</p>
          <SourceDiff
            v-else-if="installedSource || installSource"
            :before="installedSource"
            :after="installSource"
            label="与已安装版本的源码差异"
            empty-text="两个版本的源码完全相同"
          />
          <p v-else-if="installSourceError" class="py-6 text-center text-xs text-destructive">{{ installSourceError }}</p>
          <p v-else class="py-6 text-center text-xs text-muted-foreground">暂无可对比的源码</p>
        </div>

        <div v-else-if="installTab === 'changelog'">
          <PluginDocumentPreview
            :index-url="installTarget.source.index_url"
            :plugin="installTarget.plugin"
            :version="installTarget.version.version"
            kind="CHANGELOG"
          />
        </div>

        <div v-else-if="installTab === 'source'">
          <p v-if="installSourceLoading" class="py-6 text-center text-xs text-muted-foreground">加载中…</p>
          <pre v-else-if="installSource" class="max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]">{{ installSource }}</pre>
          <p v-else-if="installSourceError" class="py-6 text-center text-xs text-destructive">{{ installSourceError }}</p>
          <p v-else class="py-6 text-center text-xs text-muted-foreground">暂无源码</p>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" :disabled="Boolean(installing)" @click="installTarget = null">取消</AppButton>
        <AppButton
          :loading="Boolean(installing)"
          :disabled="Boolean(installSourceError) || installSourceLoading"
          @click="confirmInstall"
        >
          确认安装
        </AppButton>
      </template>
    </AppDialog>

    <!-- 批量更新 -->
    <AppDialog :model-value="updateSelection !== null" title="检查更新" size="lg" @update:model-value="updateSelection = null">
      <div class="space-y-2">
        <p class="text-xs text-muted-foreground">仅当本地版本与索引记录一致时才会更新；已修改、已停用或索引不可信的版本会被跳过。</p>
        <div v-for="item in updateSelection?.updates ?? []" :key="item.plugin.key" class="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ item.plugin.name }}</p>
            <p class="font-mono text-[11px] text-muted-foreground">
              v{{ item.installed.meta.version }} → v{{ item.target.version }}
            </p>
          </div>
          <AppBadge v-if="item.skip" variant="warning">
            {{ { disabled: '已停用', revoked: '已下架', unverified: '未校验', modified: '本地已修改' }[item.skip] }}
          </AppBadge>
          <AppBadge v-else variant="info">可更新</AppBadge>
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" :disabled="updating" @click="updateSelection = null">取消</AppButton>
        <AppButton :disabled="!updateCount" :loading="updating" @click="confirmBatchUpdate">
          更新 {{ updateCount }} 个插件
        </AppButton>
      </template>
    </AppDialog>
  </div>
</template>
