<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-vue-next'

import * as channelApi from './channelApi'
import ModelMappingEditor from './ModelMappingEditor.vue'
import PluginCredentialPanel from './dialogs/PluginCredentialPanel.vue'
import PluginLoginDialog from './dialogs/PluginLoginDialog.vue'
import {
  CHANNEL_TYPE_ADVANCED_CUSTOM,
  CHANNEL_TYPE_TASK_PLUGIN,
  CLAUDE_FIELD_PASSTHROUGH_TYPES,
  FIELD_PASSTHROUGH_TYPES,
  HTTP_PROTOCOL_HTTP1,
  MODEL_FETCHABLE_TYPES,
  OPENAI_FIELD_PASSTHROUGH_TYPES,
  parseChannelSettings,
} from './channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppDrawer from '@/components/ui/AppDrawer.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
  typeOptions: { label: string; value: number }[]
  modelOptions: string[]
  groupOptions: string[]
  defaultBaseUrls: Record<string, string>
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const isUpdate = computed(() => !!props.channel)
const title = computed(() => (isUpdate.value ? '编辑渠道' : '新建渠道'))

const loading = ref(false)
const saving = ref(false)
const showAdvanced = ref(false)
const redirectPanelOpen = ref(false)
const loginOpen = ref(false)
const loginChannelId = ref(0)
const loginKeyIndex = ref<number | null>(null)
const loginAdd = ref(false)
const credentialPanel = ref<InstanceType<typeof PluginCredentialPanel> | null>(null)

interface FormState {
  name: string
  type: string
  status: number
  base_url: string
  key: string
  key_mode: 'append' | 'replace'
  models: string[]
  groups: string[]
  model_mapping: string
  priority: string
  weight: string
  test_model: string
  auto_ban: number
  openai_organization: string
  tag: string
  remark: string
  other: string
  status_code_mapping: string
  param_override: string
  header_override: string
  // 设置 JSON
  proxy: string
  force_format: boolean
  thinking_to_content: boolean
  pass_through_body_enabled: boolean
  system_prompt: string
  system_prompt_override: boolean
  tls_insecure_skip_verify: boolean
  responses_websocket_enabled: boolean
  http_protocol: 'auto' | 'http1'
  http2_connection_shards: string
  task_plugin_key: string
  task_extend_plugin_keys: string[]
  request_plugins: string[]
  // 按渠道类型区分的设置 JSON
  is_enterprise_account: boolean
  vertex_key_type: 'json' | 'api_key'
  vertex_project_id: string
  vertex_api_version: 'v1' | 'v1beta1'
  aws_key_type: 'ak_sk' | 'api_key'
  aws_api_type: 'invoke_model' | 'mantle'
  azure_responses_version: string
  allow_service_tier: boolean
  disable_store: boolean
  allow_safety_identifier: boolean
  allow_include_obfuscation: boolean
  allow_inference_geo: boolean
  allow_speed: boolean
  claude_beta_query: boolean
  ollama_openai_chat: boolean
  disable_task_polling_sleep: boolean
  upstream_model_update_check_enabled: boolean
  upstream_model_update_auto_sync_enabled: boolean
  upstream_model_update_ignored_models: string
  advanced_custom: string
  plugin_config: string
  plugin_routes: string
  // 多密钥创建
  multi_key_mode: 'single' | 'batch' | 'multi_to_single'
  multi_key_type: 'random' | 'polling'
  batch_add_set_key_prefix_2_name: boolean
}

function emptyForm(): FormState {
  return {
    name: '',
    type: '1',
    status: 1,
    base_url: '',
    key: '',
    key_mode: 'append',
    models: [],
    groups: ['default'],
    model_mapping: '',
    priority: '0',
    weight: '1',
    test_model: '',
    auto_ban: 1,
    openai_organization: '',
    tag: '',
    remark: '',
    other: '',
    status_code_mapping: '',
    param_override: '',
    header_override: '',
    proxy: '',
    force_format: false,
    thinking_to_content: false,
    pass_through_body_enabled: false,
    system_prompt: '',
    system_prompt_override: false,
    tls_insecure_skip_verify: false,
    responses_websocket_enabled: false,
    http_protocol: 'auto',
    http2_connection_shards: '1',
    task_plugin_key: '',
    task_extend_plugin_keys: [],
    request_plugins: [],
    vertex_key_type: 'json',
    vertex_project_id: '',
    vertex_api_version: 'v1',
    aws_key_type: 'ak_sk',
    aws_api_type: 'invoke_model',
    azure_responses_version: '',
    is_enterprise_account: false,
    allow_service_tier: false,
    allow_safety_identifier: false,
    allow_inference_geo: false,
    allow_include_obfuscation: false,
    allow_speed: false,
    disable_store: false,
    disable_task_polling_sleep: false,
    claude_beta_query: false,
    ollama_openai_chat: false,
    upstream_model_update_check_enabled: false,
    upstream_model_update_auto_sync_enabled: false,
    upstream_model_update_ignored_models: '',
    advanced_custom: '',
    plugin_config: '',
    plugin_routes: '',
    multi_key_mode: 'single',
    multi_key_type: 'random',
    batch_add_set_key_prefix_2_name: false,
  }
}

const form = ref<FormState>(emptyForm())

const autoBanOptions = [
  { label: '启用自动禁用', value: 1 },
  { label: '关闭自动禁用', value: 0 },
]
const modeOptions = [
  { label: '单个渠道', value: 'single' },
  { label: '批量创建（每行密钥一个渠道）', value: 'batch' },
  { label: '合并为多密钥渠道', value: 'multi_to_single' },
]
const keyTypeOptions = [
  { label: '随机', value: 'random' },
  { label: '轮询', value: 'polling' },
]
const httpProtocolOptions = [
  { label: '自动（HTTP/2）', value: 'auto' },
  { label: '强制 HTTP/1.1', value: HTTP_PROTOCOL_HTTP1 },
]
const vertexKeyTypeOptions = [
  { label: 'Service Account JSON', value: 'json' },
  { label: 'API Key', value: 'api_key' },
]
const awsKeyTypeOptions = [
  { label: 'Access Key / Secret', value: 'ak_sk' },
  { label: 'API Key', value: 'api_key' },
]
const awsApiTypeOptions = [
  { label: 'InvokeModel', value: 'invoke_model' },
  { label: 'Mantle', value: 'mantle' },
]

const pluginOptions = ref<channelApi.TaskPluginOption[]>([])
const pluginLoading = ref(false)
const refreshingCodex = ref(false)

const typeNumber = computed(() => Number(form.value.type))
const isNewApi = computed(() => typeNumber.value === 60)
const isCodex = computed(() => typeNumber.value === 57)
const isTaskPlugin = computed(() => typeNumber.value === CHANNEL_TYPE_TASK_PLUGIN)
const selectedPlugin = computed(() =>
  pluginOptions.value.find((p) => p.key === form.value.task_plugin_key)
)
/** 自带登录的插件用凭证面板替代手工密钥输入。 */
const pluginLogin = computed(
  () => isTaskPlugin.value && selectedPlugin.value?.login === true
)
const isMultiKeyCreation = computed(
  () => !isUpdate.value && !pluginLogin.value && form.value.multi_key_mode !== 'single'
)
const isEditingMultiKey = computed(() =>
  isUpdate.value && (props.channel?.channel_info as { is_multi_key?: boolean } | undefined)?.is_multi_key === true
)

const availableModels = computed(() => {
  const extra = form.value.models.filter((model) => !props.modelOptions.includes(model))
  return [...extra, ...props.modelOptions]
})

const modelFetchable = computed(() => MODEL_FETCHABLE_TYPES.has(typeNumber.value))
const showPassthrough = computed(() => FIELD_PASSTHROUGH_TYPES.has(typeNumber.value))
const showOpenAIFields = computed(() => OPENAI_FIELD_PASSTHROUGH_TYPES.has(typeNumber.value))
const showClaudeFields = computed(() => CLAUDE_FIELD_PASSTHROUGH_TYPES.has(typeNumber.value))

function parseObj(value: string | null | undefined): Record<string, unknown> {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function getSetting(key: string): unknown {
  return parseObj(props.channel?.setting)[key]
}

function getSettings(key: string): unknown {
  return parseObj(props.channel?.settings)[key]
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function bool(value: unknown): boolean {
  return value === true
}

function arr(value: unknown): string[] {
  return Array.isArray(value) ? value.map((v) => String(v)).filter(Boolean) : []
}

function stringify(value: unknown): string {
  if (!value || (typeof value === 'object' && !Object.keys(value as object).length)) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return ''
  }
}

watch(
  () => [props.modelValue, props.channel?.id] as const,
  async ([open]) => {
    if (!open) return
    if (!props.channel) {
      form.value = emptyForm()
      showAdvanced.value = false
      return
    }
    loading.value = true
    try {
      const res = await channelApi.getChannel(props.channel.id)
      const channel = res.data ?? props.channel
      const setting = parseObj(channel.setting)
      const settings = parseObj(channel.settings)
      const shards = Number(setting.http2_connection_shards)
      form.value = {
        name: channel.name || '',
        type: String(channel.type ?? 1),
        status: channel.status ?? 1,
        base_url: channel.base_url || '',
        key: '',
        key_mode: 'append',
        models: (channel.models || '').split(',').filter(Boolean),
        groups: (channel.group || 'default').split(',').filter(Boolean),
        model_mapping: channel.model_mapping || '',
        priority: String(channel.priority ?? 0),
        weight: String(channel.weight ?? 1),
        test_model: channel.test_model || '',
        auto_ban: channel.auto_ban ?? 1,
        openai_organization: channel.openai_organization || '',
        tag: channel.tag || '',
        remark: channel.remark || '',
        other: channel.other || '',
        status_code_mapping: channel.status_code_mapping || '',
        param_override: channel.param_override || '',
        header_override: channel.header_override || '',
        proxy: str(setting.proxy),
        force_format: bool(setting.force_format),
        thinking_to_content: bool(setting.thinking_to_content),
        pass_through_body_enabled: bool(setting.pass_through_body_enabled),
        system_prompt: str(setting.system_prompt),
        system_prompt_override: bool(setting.system_prompt_override),
        tls_insecure_skip_verify: bool(setting.tls_insecure_skip_verify),
        responses_websocket_enabled: bool(setting.responses_websocket_enabled),
        http_protocol: setting.http_protocol === HTTP_PROTOCOL_HTTP1 ? 'http1' : 'auto',
        http2_connection_shards: Number.isFinite(shards) && shards > 0 ? String(shards) : '1',
        task_plugin_key: str(setting.task_plugin_key),
        task_extend_plugin_keys: arr(setting.task_extend_plugin_keys),
        request_plugins: arr(setting.request_plugins),
        is_enterprise_account: bool(settings.openrouter_enterprise),
        vertex_key_type: settings.vertex_key_type === 'api_key' ? 'api_key' : 'json',
        vertex_project_id: str(settings.vertex_project_id),
        vertex_api_version: settings.vertex_api_version === 'v1beta1' ? 'v1beta1' : 'v1',
        aws_key_type: settings.aws_key_type === 'api_key' ? 'api_key' : 'ak_sk',
        aws_api_type: settings.aws_api_type === 'mantle' ? 'mantle' : 'invoke_model',
        azure_responses_version: str(settings.azure_responses_version),
        allow_service_tier: bool(settings.allow_service_tier),
        disable_store: bool(settings.disable_store),
        allow_safety_identifier: bool(settings.allow_safety_identifier),
        allow_include_obfuscation: bool(settings.allow_include_obfuscation),
        allow_inference_geo: bool(settings.allow_inference_geo),
        allow_speed: bool(settings.allow_speed),
        claude_beta_query: bool(settings.claude_beta_query),
        ollama_openai_chat: bool(settings.ollama_openai_chat),
        disable_task_polling_sleep: bool(settings.disable_task_polling_sleep),
        upstream_model_update_check_enabled: bool(settings.upstream_model_update_check_enabled),
        upstream_model_update_auto_sync_enabled: bool(settings.upstream_model_update_auto_sync_enabled),
        upstream_model_update_ignored_models: Array.isArray(settings.upstream_model_update_ignored_models)
          ? settings.upstream_model_update_ignored_models.join(',')
          : str(settings.upstream_model_update_ignored_models),
        advanced_custom: stringify(settings.advanced_custom),
        plugin_config: stringify(settings.plugin_config),
        plugin_routes: stringify(settings.plugin_routes),
        multi_key_mode: 'single',
        multi_key_type: 'random',
        batch_add_set_key_prefix_2_name: false,
      }
      showAdvanced.value = !!(
        channel.param_override || channel.header_override || form.value.proxy ||
        form.value.system_prompt || form.value.advanced_custom ||
        form.value.plugin_config || form.value.other
      )
    } catch (error) {
      toastFromError(error, '加载渠道详情失败')
    } finally {
      loading.value = false
    }
  },
  { immediate: true }
)

watch(
  () => [props.modelValue, pluginOptions.value.length] as const,
  ([open, count]) => {
    if (!open || count) return
    pluginLoading.value = true
    channelApi.getTaskPluginOptions()
      .then((res) => {
        pluginOptions.value = (res.data ?? []).filter(
          (p) => p.task !== false || p.provider === true || p.login === true
        )
      })
      .catch(() => {
      })
      .finally(() => {
        pluginLoading.value = false
      })
  },
  { immediate: true }
)

watch(
  () => form.value.type,
  (type, previous) => {
    if (form.value.base_url && form.value.base_url !== props.defaultBaseUrls[String(previous)]) return
    form.value.base_url = props.defaultBaseUrls[String(type)] || ''
  }
)

function toggleModel(model: string) {
  const i = form.value.models.indexOf(model)
  if (i >= 0) form.value.models.splice(i, 1)
  else form.value.models.push(model)
}

function toggleGroup(group: string) {
  const i = form.value.groups.indexOf(group)
  if (i >= 0) {
    if (form.value.groups.length > 1) form.value.groups.splice(i, 1)
  } else form.value.groups.push(group)
}

function toggleInList(key: 'task_extend_plugin_keys' | 'request_plugins', value: string) {
  const list = form.value[key]
  const i = list.indexOf(value)
  if (i >= 0) list.splice(i, 1)
  else list.push(value)
}

function applyDefaultBaseUrl() {
  form.value.base_url = props.defaultBaseUrls[form.value.type] || ''
}

function parseJsonField(value: string, label: string, allowArray = false): string | null {
  if (!value.trim()) return ''
  try {
    const parsed = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null || (!allowArray && Array.isArray(parsed))) {
      toast.error(`${label}必须是 JSON 对象`)
      return null
    }
    return JSON.stringify(parsed)
  } catch {
    toast.error(`${label}不是合法的 JSON`)
    return null
  }
}

function normalizeBaseUrl(value: string): string {
  return String(value || '').trim().replace(/\/+$/, '')
}

function buildSetting(): string {
  const d = form.value
  const setting: Record<string, unknown> = {
    task_plugin_key: isTaskPlugin.value ? d.task_plugin_key.trim() : undefined,
    task_extend_plugin_keys: isNewApi.value && d.task_extend_plugin_keys.length ? d.task_extend_plugin_keys : undefined,
    request_plugins: d.request_plugins.length ? d.request_plugins : undefined,
    force_format: d.force_format,
    thinking_to_content: d.thinking_to_content,
    proxy: d.proxy.trim(),
    pass_through_body_enabled: d.pass_through_body_enabled,
    responses_websocket_enabled: d.responses_websocket_enabled,
    system_prompt: d.system_prompt,
    system_prompt_override: d.system_prompt_override,
  }
  const shards = Number(d.http2_connection_shards)
  if (d.http_protocol === HTTP_PROTOCOL_HTTP1) setting.http_protocol = HTTP_PROTOCOL_HTTP1
  else if (shards > 1) setting.http2_connection_shards = shards
  if (d.tls_insecure_skip_verify) setting.tls_insecure_skip_verify = true
  Object.keys(setting).forEach((key) => {
    if (setting[key] === undefined || setting[key] === '') delete setting[key]
  })
  return JSON.stringify(setting)
}

function buildSettings(): string {
  const d = form.value
  const settings: Record<string, unknown> = parseObj(props.channel?.settings)
  const type = typeNumber.value

  if (type === 41) {
    settings.vertex_key_type = d.vertex_key_type
    if (d.vertex_key_type === 'api_key' && d.vertex_project_id.trim()) settings.vertex_project_id = d.vertex_project_id.trim()
    else delete settings.vertex_project_id
    settings.vertex_api_version = d.vertex_api_version
  } else {
    delete settings.vertex_key_type
    delete settings.vertex_project_id
    delete settings.vertex_api_version
  }

  if (type === 3 && d.azure_responses_version.trim()) settings.azure_responses_version = d.azure_responses_version.trim()
  else delete settings.azure_responses_version

  if (type === 20) settings.openrouter_enterprise = d.is_enterprise_account
  else delete settings.openrouter_enterprise

  if (type === 33) {
    settings.aws_key_type = d.aws_key_type
    settings.aws_api_type = d.aws_api_type
  } else {
    delete settings.aws_key_type
    delete settings.aws_api_type
  }

  if (showPassthrough.value) settings.allow_service_tier = d.allow_service_tier
  else delete settings.allow_service_tier

  if (showOpenAIFields.value) {
    settings.disable_store = d.disable_store
    settings.allow_safety_identifier = d.allow_safety_identifier
    settings.allow_include_obfuscation = d.allow_include_obfuscation
  } else {
    delete settings.disable_store
    delete settings.allow_safety_identifier
    delete settings.allow_include_obfuscation
  }

  if (showOpenAIFields.value || showClaudeFields.value) settings.allow_inference_geo = d.allow_inference_geo
  else delete settings.allow_inference_geo

  if (showClaudeFields.value) settings.allow_speed = d.allow_speed
  else delete settings.allow_speed

  if (type === 14) settings.claude_beta_query = d.claude_beta_query
  else delete settings.claude_beta_query

  if (type === 4) settings.ollama_openai_chat = d.ollama_openai_chat
  else delete settings.ollama_openai_chat

  settings.disable_task_polling_sleep = d.disable_task_polling_sleep

  if (modelFetchable.value || isTaskPlugin.value) {
    settings.upstream_model_update_check_enabled = d.upstream_model_update_check_enabled
    settings.upstream_model_update_auto_sync_enabled = d.upstream_model_update_check_enabled && d.upstream_model_update_auto_sync_enabled
    settings.upstream_model_update_ignored_models = [...new Set(
      d.upstream_model_update_ignored_models.split(',').map((m) => m.trim()).filter(Boolean)
    )]
  } else {
    delete settings.upstream_model_update_check_enabled
    delete settings.upstream_model_update_auto_sync_enabled
    delete settings.upstream_model_update_ignored_models
  }

  if (type === CHANNEL_TYPE_ADVANCED_CUSTOM && d.advanced_custom.trim()) {
    try {
      settings.advanced_custom = JSON.parse(d.advanced_custom)
    } catch {
    }
  } else delete settings.advanced_custom

  if (isTaskPlugin.value && d.plugin_config.trim()) {
    try {
      settings.plugin_config = JSON.parse(d.plugin_config)
    } catch {
    }
  } else delete settings.plugin_config

  if (isTaskPlugin.value && d.plugin_routes.trim()) {
    try {
      settings.plugin_routes = JSON.parse(d.plugin_routes)
    } catch {
    }
  } else delete settings.plugin_routes

  return JSON.stringify(settings)
}

function close() {
  emit('update:modelValue', false)
}

function openLogin(keyIndex: number | null, add = false) {
  if (!pluginLogin.value) return
  if (!isUpdate.value || !props.channel) {
    toast.info('请先保存渠道，再进行插件登录')
    return
  }
  loginChannelId.value = props.channel.id
  loginKeyIndex.value = keyIndex
  loginAdd.value = add
  loginOpen.value = true
}

function onLoginDone() {
  credentialPanel.value?.refresh()
}

async function refreshCodex() {
  if (!props.channel) return
  refreshingCodex.value = true
  try {
    await channelApi.refreshCodexCredential(props.channel.id)
    toast.success('Codex 凭证已刷新')
  } catch (error) {
    toastFromError(error, '刷新凭证失败')
  } finally {
    refreshingCodex.value = false
  }
}

async function save() {
  const d = form.value
  if (!d.name.trim()) {
    toast.error('请填写渠道名称')
    return
  }
  if (!d.models.length) {
    toast.error('请至少选择一个模型')
    return
  }
  if (isTaskPlugin.value && !d.task_plugin_key) {
    toast.error('任务插件渠道必须选择插件')
    return
  }
  if ([3, 8, 36, 45, 60, CHANNEL_TYPE_TASK_PLUGIN, 62, 63].includes(typeNumber.value) && !d.base_url.trim()) {
    toast.error('该渠道类型必须填写 Base URL')
    return
  }
  if ([3, 18, 21, 39, 41, 49].includes(typeNumber.value) && !d.other.trim()) {
    toast.error('该渠道类型必须填写其他配置')
    return
  }

  const modelMapping = parseJsonField(d.model_mapping, '模型映射')
  const statusCodeMapping = parseJsonField(d.status_code_mapping, '状态码映射')
  const paramOverride = parseJsonField(d.param_override, '参数覆盖')
  const headerOverride = parseJsonField(d.header_override, '请求头覆盖')
  if (modelMapping === null || statusCodeMapping === null || paramOverride === null || headerOverride === null) return

  for (const [value, label] of [
    [d.advanced_custom, '高级自定义配置'],
    [d.plugin_config, '插件配置'],
    [d.plugin_routes, '插件路由'],
  ] as const) {
    if (parseJsonField(value, label, true) === null) return
  }

  const shards = Number(d.http2_connection_shards)
  if (!Number.isInteger(shards) || shards < 1 || shards > 8) {
    toast.error('HTTP/2 分片数必须为 1 到 8 之间的整数')
    return
  }
  if (d.http_protocol === HTTP_PROTOCOL_HTTP1 && shards > 1) {
    toast.error('HTTP/1.1 模式下分片数必须为 1')
    return
  }

  saving.value = true
  try {
    const base: Record<string, unknown> = {
      name: d.name.trim(),
      type: typeNumber.value,
      base_url: normalizeBaseUrl(d.base_url),
      models: d.models.join(','),
      group: d.groups.join(','),
      model_mapping: modelMapping || '',
      status_code_mapping: statusCodeMapping || '',
      param_override: paramOverride || '',
      header_override: headerOverride || '',
      priority: Number(d.priority || 0),
      weight: Number(d.weight || 1),
      test_model: d.test_model.trim(),
      auto_ban: Number(d.auto_ban),
      tag: d.tag.trim(),
      remark: d.remark.trim(),
      other: d.other.trim(),
      openai_organization: d.openai_organization.trim(),
      setting: buildSetting(),
      settings: buildSettings(),
    }

    if (pluginLogin.value) base.key = ''

    if (props.channel) {
      if (d.key.trim() && !pluginLogin.value) base.key = d.key.trim()
      const payload: Record<string, unknown> = { id: props.channel.id, ...base }
      if (isEditingMultiKey.value && d.key.trim()) payload.key_mode = d.key_mode
      if (isEditingMultiKey.value) payload.multi_key_mode = d.multi_key_type
      await channelApi.updateChannel(props.channel.id, payload)
      toast.success('渠道已更新')
    } else {
      if (!d.key.trim() && !isTaskPlugin.value && !pluginLogin.value) {
        toast.error('请填写密钥')
        return
      }
      const channel = { ...base, key: pluginLogin.value ? '' : d.key.trim(), status: d.status }
      const result = await channelApi.createChannel({
        mode: pluginLogin.value ? 'single' : d.multi_key_mode,
        multi_key_mode: d.multi_key_mode === 'multi_to_single' ? d.multi_key_type : undefined,
        batch_add_set_key_prefix_2_name: d.multi_key_mode === 'batch' ? d.batch_add_set_key_prefix_2_name : undefined,
        channel,
      })
      toast.success('渠道已创建')
      // 登录插件新建后立即进入登录流程。
      const createdId = result.data?.ids?.[0]
      if (pluginLogin.value && createdId) {
        loginChannelId.value = createdId
        loginKeyIndex.value = null
        loginAdd.value = false
        loginOpen.value = true
      }
    }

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
    :description="isUpdate ? '修改上游渠道配置；密钥留空表示保持不变' : '配置上游模型服务的接入信息'"
    width="720px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">加载中…</div>
    <div v-else class="space-y-5">
      <section class="space-y-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">基本信息</h3>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">渠道名称</label>
            <AppInput v-model="form.name" placeholder="例如：DeepSeek 官方" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">渠道类型</label>
            <AppSelect v-model="form.type" :options="typeOptions" />
          </div>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">Base URL</label>
          <div class="flex items-center gap-2">
            <AppInput v-model="form.base_url" placeholder="https://api.example.com" />
            <AppButton size="sm" variant="outline" @click="applyDefaultBaseUrl">使用默认</AppButton>
          </div>
        </div>

        <div v-if="isTaskPlugin" class="space-y-1.5">
          <label class="text-xs font-medium">任务插件</label>
          <AppSelect
            :model-value="form.task_plugin_key"
            :options="pluginOptions.map((p) => ({ label: p.name, value: p.key }))"
            placeholder="选择插件"
            @update:model-value="form.task_plugin_key = String($event)"
          />
        </div>

        <PluginCredentialPanel
          v-if="pluginLogin"
          ref="credentialPanel"
          :channel-id="isUpdate ? props.channel?.id ?? null : null"
          :multi-key="isEditingMultiKey"
          :disabled="saving"
          @login="(keyIndex, add) => openLogin(keyIndex, add)"
        />
        <div v-else class="space-y-1.5">
          <label class="text-xs font-medium">{{ isUpdate ? '密钥（留空保持不变）' : isMultiKeyCreation ? '密钥（每行一个）' : '密钥' }}</label>
          <AppTextarea v-if="isMultiKeyCreation" v-model="form.key" :rows="5" placeholder="每行一个上游服务密钥" />
          <AppInput v-else v-model="form.key" type="password" placeholder="上游服务密钥" autocomplete="off" />
        </div>

        <div v-if="isEditingMultiKey" class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">密钥写入方式</label>
            <AppSelect v-model="form.key_mode" :options="[{ label: '追加到现有密钥', value: 'append' }, { label: '替换全部密钥', value: 'replace' }]" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">多密钥模式</label>
            <AppSelect v-model="form.multi_key_type" :options="keyTypeOptions" />
          </div>
        </div>

        <div v-if="!isUpdate && !pluginLogin" class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">添加模式</label>
            <AppSelect v-model="form.multi_key_mode" :options="modeOptions" />
          </div>
          <div v-if="form.multi_key_mode === 'multi_to_single'" class="space-y-1.5">
            <label class="text-xs font-medium">多密钥模式</label>
            <AppSelect v-model="form.multi_key_type" :options="keyTypeOptions" />
          </div>
        </div>
        <label v-if="!isUpdate && !pluginLogin && form.multi_key_mode === 'batch'" class="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
          <span>将密钥前缀写入渠道名称</span>
          <AppSwitch v-model="form.batch_add_set_key_prefix_2_name" />
        </label>

        <div v-if="typeNumber === 1" class="space-y-1.5">
          <label class="text-xs font-medium">OpenAI Organization</label>
          <AppInput v-model="form.openai_organization" placeholder="可选" />
        </div>

        <div v-if="isCodex && isUpdate" class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <span class="text-xs font-medium">刷新 Codex 凭证</span>
          <AppButton size="sm" variant="outline" :loading="refreshingCodex" @click="refreshCodex"><RefreshCw class="size-3.5" /> 刷新</AppButton>
        </div>

        <div v-if="!isUpdate" class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <span class="text-xs font-medium">创建后立即启用</span>
          <AppSwitch :model-value="form.status === 1" @update:model-value="form.status = $event ? 1 : 2" />
        </div>
      </section>

      <section class="space-y-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">模型与路由</h3>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">支持模型（可多选）</label>
          <div class="max-h-36 overflow-y-auto rounded-lg border border-border p-2">
            <label v-for="model in availableModels" :key="model" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
              <input type="checkbox" class="size-3.5 accent-primary" :checked="form.models.includes(model)" @change="toggleModel(model)" />
              {{ model }}
            </label>
            <p v-if="!availableModels.length" class="py-2 text-center text-[11px] text-muted-foreground">暂无可用模型</p>
          </div>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">用户分组（可多选）</label>
          <div class="flex flex-wrap gap-2 rounded-lg border border-border p-2">
            <label v-for="group in (props.groupOptions.length ? props.groupOptions : ['default'])" :key="group" class="flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-2 py-1 text-[11px]">
              <input type="checkbox" class="size-3 accent-primary" :checked="form.groups.includes(group)" @change="toggleGroup(group)" />
              {{ group }}
            </label>
          </div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">优先级</label>
            <AppInput v-model="form.priority" type="number" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">权重</label>
            <AppInput v-model="form.weight" type="number" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">自动禁用</label>
            <AppSelect v-model="form.auto_ban" :options="autoBanOptions" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">测试模型</label>
            <AppInput v-model="form.test_model" placeholder="可选" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">标签</label>
            <AppInput v-model="form.tag" placeholder="可选" />
          </div>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">备注</label>
          <AppTextarea v-model="form.remark" :rows="2" placeholder="仅管理员可见" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">其他配置（other）</label>
          <AppInput v-model="form.other" placeholder="部分渠道类型需要额外配置" />
        </div>
      </section>

      <section class="overflow-hidden rounded-lg border border-border">
        <button
          type="button"
          class="flex w-full items-center justify-between bg-muted/30 px-3 py-2.5 text-xs font-medium"
          @click="showAdvanced = !showAdvanced"
        >
          高级设置
          <ChevronDown v-if="!showAdvanced" class="size-3.5" />
          <ChevronUp v-else class="size-3.5" />
        </button>
        <div v-if="showAdvanced" class="space-y-5 p-3">
          <div class="space-y-3">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">请求覆盖与代理</h4>
            <div class="col-span-2 space-y-1.5 rounded-lg border border-border p-2.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium">模型映射 / 重定向</label>
                <AppButton size="sm" variant="link" @click="redirectPanelOpen = true">打开重定向面板</AppButton>
              </div>
              <ModelMappingEditor
                v-model="form.model_mapping"
                :model-options="availableModels"
                :disabled="saving"
              />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label class="text-xs font-medium">状态码映射（JSON 对象）</label>
                <AppTextarea v-model="form.status_code_mapping" :rows="2" placeholder='{"429":"500"}' />
              </div>
              <div class="space-y-1.5">
                <label class="text-xs font-medium">参数覆盖（JSON 对象）</label>
                <AppTextarea v-model="form.param_override" :rows="2" placeholder='{"temperature":0.7}' />
              </div>
              <div class="space-y-1.5">
                <label class="text-xs font-medium">请求头覆盖（JSON 对象）</label>
                <AppTextarea v-model="form.header_override" :rows="2" placeholder='{"X-Custom":"value"}' />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label class="text-xs font-medium">代理地址</label>
                <AppInput v-model="form.proxy" placeholder="http://user:pass@host:port" />
              </div>
              <div class="space-y-1.5">
                <label class="text-xs font-medium">HTTP 协议</label>
                <AppSelect v-model="form.http_protocol" :options="httpProtocolOptions" />
              </div>
              <div v-if="form.http_protocol !== 'http1'" class="space-y-1.5">
                <label class="text-xs font-medium">HTTP/2 连接分片（1-8）</label>
                <AppInput v-model="form.http2_connection_shards" type="number" />
              </div>
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium">系统提示词</label>
              <AppTextarea v-model="form.system_prompt" :rows="2" placeholder="覆盖上游请求的 system 提示词" />
              <label class="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                <AppSwitch v-model="form.system_prompt_override" /> 强制覆盖请求中的 system 提示词
              </label>
            </div>
            <div class="grid gap-2 sm:grid-cols-2">
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>强制格式化响应</span><AppSwitch v-model="form.force_format" />
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>思考内容转为正文</span><AppSwitch v-model="form.thinking_to_content" />
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>透传请求体</span><AppSwitch v-model="form.pass_through_body_enabled" />
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>跳过 TLS 证书校验</span><AppSwitch v-model="form.tls_insecure_skip_verify" />
              </label>
              <label v-if="typeNumber === 61 || typeNumber === 60" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>Responses WebSocket</span><AppSwitch v-model="form.responses_websocket_enabled" />
              </label>
            </div>
          </div>

          <div v-if="isNewApi" class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">插件绑定</h4>
            <div class="space-y-1.5">
              <label class="text-xs font-medium">扩展上游插件</label>
              <div class="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                <label v-for="p in pluginOptions.filter((x) => x.provider === true || x.models?.length)" :key="p.key" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
                  <input type="checkbox" class="size-3.5 accent-primary" :checked="form.task_extend_plugin_keys.includes(p.key)" @change="toggleInList('task_extend_plugin_keys', p.key)" />
                  {{ p.name }}
                </label>
                <p v-if="!pluginOptions.length" class="py-2 text-center text-[11px] text-muted-foreground">暂无可用插件</p>
              </div>
            </div>
          </div>

          <div class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">请求处理插件</h4>
            <div class="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
              <label v-for="p in pluginOptions.filter((x) => x.transform === true || x.optional === true)" :key="p.key" class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
                <input type="checkbox" class="size-3.5 accent-primary" :checked="form.request_plugins.includes(p.key)" @change="toggleInList('request_plugins', p.key)" />
                {{ p.name }}
              </label>
              <p v-if="!pluginOptions.length" class="py-2 text-center text-[11px] text-muted-foreground">暂无可用插件</p>
            </div>
          </div>

          <div v-if="showPassthrough" class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">字段透传</h4>
            <div class="grid gap-2 sm:grid-cols-2">
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>允许 service_tier</span><AppSwitch v-model="form.allow_service_tier" />
              </label>
              <label v-if="showOpenAIFields" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>禁用 store</span><AppSwitch v-model="form.disable_store" />
              </label>
              <label v-if="showOpenAIFields" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>允许 safety_identifier</span><AppSwitch v-model="form.allow_safety_identifier" />
              </label>
              <label v-if="showOpenAIFields" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>包含 usage 混淆</span><AppSwitch v-model="form.allow_include_obfuscation" />
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>允许推理地域</span><AppSwitch v-model="form.allow_inference_geo" />
              </label>
              <label v-if="showClaudeFields" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>允许 speed 模式</span><AppSwitch v-model="form.allow_speed" />
              </label>
              <label v-if="typeNumber === 14" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>Claude beta query</span><AppSwitch v-model="form.claude_beta_query" />
              </label>
              <label v-if="typeNumber === 4" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>Ollama 使用 OpenAI 兼容接口</span><AppSwitch v-model="form.ollama_openai_chat" />
              </label>
              <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>禁用任务轮询休眠</span><AppSwitch v-model="form.disable_task_polling_sleep" />
              </label>
            </div>
          </div>

          <div v-if="typeNumber === 20 || typeNumber === 41 || typeNumber === 33 || typeNumber === 3" class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">类型专属配置</h4>
            <div class="grid grid-cols-2 gap-3">
              <label v-if="typeNumber === 20" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span>OpenRouter 企业账号</span><AppSwitch v-model="form.is_enterprise_account" />
              </label>
              <template v-if="typeNumber === 41">
                <div class="space-y-1.5">
                  <label class="text-xs font-medium">Vertex 密钥类型</label>
                  <AppSelect v-model="form.vertex_key_type" :options="vertexKeyTypeOptions" />
                </div>
                <div v-if="form.vertex_key_type === 'api_key'" class="space-y-1.5">
                  <label class="text-xs font-medium">Vertex Project ID</label>
                  <AppInput v-model="form.vertex_project_id" />
                </div>
                <div class="space-y-1.5">
                  <label class="text-xs font-medium">Vertex API 版本</label>
                  <AppSelect v-model="form.vertex_api_version" :options="[{ label: 'v1', value: 'v1' }, { label: 'v1beta1', value: 'v1beta1' }]" />
                </div>
              </template>
              <template v-if="typeNumber === 33">
                <div class="space-y-1.5">
                  <label class="text-xs font-medium">AWS 密钥类型</label>
                  <AppSelect v-model="form.aws_key_type" :options="awsKeyTypeOptions" />
                </div>
                <div class="space-y-1.5">
                  <label class="text-xs font-medium">AWS API 类型</label>
                  <AppSelect v-model="form.aws_api_type" :options="awsApiTypeOptions" />
                </div>
              </template>
              <div v-if="typeNumber === 3" class="space-y-1.5">
                <label class="text-xs font-medium">Azure Responses 版本</label>
                <AppInput v-model="form.azure_responses_version" />
              </div>
            </div>
          </div>

          <div v-if="modelFetchable || isTaskPlugin" class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">上游模型自动更新</h4>
            <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
              <span>启用上游模型检查</span><AppSwitch v-model="form.upstream_model_update_check_enabled" />
            </label>
            <label v-if="form.upstream_model_update_check_enabled" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
              <span>自动同步上游模型变更</span><AppSwitch v-model="form.upstream_model_update_auto_sync_enabled" />
            </label>
            <div v-if="form.upstream_model_update_check_enabled" class="space-y-1.5">
              <label class="text-xs font-medium">忽略的模型（逗号分隔）</label>
              <AppInput v-model="form.upstream_model_update_ignored_models" placeholder="model-a, model-b" />
            </div>
          </div>

          <div class="space-y-2">
            <h4 class="text-[11px] font-semibold text-muted-foreground uppercase">原始配置</h4>
            <div v-if="typeNumber === CHANNEL_TYPE_ADVANCED_CUSTOM" class="space-y-1.5">
              <label class="text-xs font-medium">高级自定义路由（JSON）</label>
              <AppTextarea v-model="form.advanced_custom" :rows="4" placeholder='{"advanced_routes":[...]}' />
            </div>
            <div v-if="isTaskPlugin" class="space-y-1.5">
              <label class="text-xs font-medium">插件配置（JSON 对象）</label>
              <AppTextarea v-model="form.plugin_config" :rows="3" placeholder='{}' />
              <label class="text-xs font-medium">插件路由开关（JSON 对象）</label>
              <AppTextarea v-model="form.plugin_routes" :rows="3" placeholder='{}' />
            </div>
          </div>
        </div>
      </section>
    </div>

    <AppDialog v-model="redirectPanelOpen" title="模型重定向面板" size="lg" elevated description="可视化配置用户调用名到上游模型名的重定向关系">
      <ModelMappingEditor
        v-model="form.model_mapping"
        :model-options="availableModels"
        :disabled="saving"
      />
      <template #footer>
        <AppButton variant="outline" @click="redirectPanelOpen = false">完成</AppButton>
      </template>
    </AppDialog>

    <PluginLoginDialog
      v-model="loginOpen"
      elevated
      :channel-id="loginChannelId"
      :key-index="loginKeyIndex"
      :add="loginAdd"
      :plugin="selectedPlugin ? { key: selectedPlugin.key, name: selectedPlugin.name } : { key: '' }"
      @done="onLoginDone"
    />

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" :disabled="loading" @click="save">
        {{ isUpdate ? '保存修改' : '创建渠道' }}
      </AppButton>
    </template>
  </AppDrawer>
</template>
