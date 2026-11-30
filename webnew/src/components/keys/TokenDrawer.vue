<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-vue-next'
import dayjs from 'dayjs'

import AppButton from '@/components/ui/AppButton.vue'
import AppDrawer from '@/components/ui/AppDrawer.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { api } from '@/lib/api'
import {
  defaultFormValues,
  fromRecord,
  quotaUnitLabel,
  toPayload,
  type ApiKeyFormValues,
  type ApiKeyRecord,
  type QuotaDisplayConfig,
} from '@/lib/api-key-form'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  record: ApiKeyRecord | null
  groups: string[]
  models: string[]
  autoGroups: string[]
  maxAutoGroups: number
  defaultUseAutoGroup: boolean
  quotaConfig: QuotaDisplayConfig
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const isUpdate = computed(() => !!props.record)
const title = computed(() => (isUpdate.value ? '编辑 API 密钥' : '新建 API 密钥'))

const form = ref<ApiKeyFormValues>(defaultFormValues(props.defaultUseAutoGroup))
const loading = ref(false)
const saving = ref(false)
const showAdvanced = ref(false)
const modelSearch = ref('')
const customGroupInput = ref('')

const groupOptions = computed(() => {
  const options = (props.groups.length ? props.groups : ['default']).map((group) => ({
    label: group,
    value: group,
  }))
  if (props.autoGroups.length && !options.some((item) => item.value === 'auto')) {
    options.unshift({ label: 'auto（跨分组自动选择）', value: 'auto' })
  }
  return options
})

const autoGroupOptions = computed(() =>
  props.autoGroups.map((group) => ({ label: group, value: group }))
)

const filteredModels = computed(() => {
  const query = modelSearch.value.trim().toLowerCase()
  return query ? props.models.filter((model) => model.toLowerCase().includes(query)) : props.models
})

const unitLabel = computed(() => quotaUnitLabel(props.quotaConfig))

const expiryLocal = computed({
  get: () => (form.value.expiredTime ? dayjs(form.value.expiredTime).format('YYYY-MM-DDTHH:mm') : ''),
  set: (value: string) => {
    form.value.expiredTime = value ? new Date(value) : null
  },
})

watch(
  () => [props.modelValue, props.record?.id] as const,
  async ([open, id]) => {
    if (!open) return
    showAdvanced.value = !!props.record?.allow_ips || !!props.record?.model_limits
    if (!props.record) {
      form.value = defaultFormValues(props.defaultUseAutoGroup)
      return
    }

    loading.value = true
    try {
      const res = await api.get<{ success: boolean; data?: ApiKeyRecord }>(`/api/token/${id}`)
      form.value = fromRecord(
        res.data ?? props.record,
        props.autoGroups,
        props.maxAutoGroups,
        props.quotaConfig
      )
    } catch (error) {
      toastFromError(error, '加载密钥详情失败')
      form.value = fromRecord(props.record, props.autoGroups, props.maxAutoGroups, props.quotaConfig)
    } finally {
      loading.value = false
    }
  },
  { immediate: true }
)

function watchGroup(value: string | number) {
  form.value.group = String(value)
  if (form.value.group !== 'auto') form.value.crossGroupRetry = false
  else form.value.crossGroupRetry = true
}

function setExpiry(months: number, days: number, hours: number) {
  if (!months && !days && !hours) {
    form.value.expiredTime = null
    return
  }
  form.value.expiredTime = dayjs()
    .add(months, 'month')
    .add(days, 'day')
    .add(hours, 'hour')
    .toDate()
}

function toggleModel(model: string) {
  const index = form.value.modelLimits.indexOf(model)
  if (index >= 0) form.value.modelLimits.splice(index, 1)
  else form.value.modelLimits.push(model)
}

function addAutoGroup() {
  const group = customGroupInput.value.trim()
  if (!group) return
  if (form.value.autoGroups.includes(group)) {
    toast.warning('该分组已在列表中')
    return
  }
  if (form.value.autoGroups.length >= props.maxAutoGroups) {
    toast.warning(`最多选择 ${props.maxAutoGroups} 个分组`)
    return
  }
  form.value.autoGroups.push(group)
  customGroupInput.value = ''
}

function moveAutoGroup(index: number, direction: -1 | 1) {
  const target = index + direction
  if (target < 0 || target >= form.value.autoGroups.length) return
  const groups = [...form.value.autoGroups]
  ;[groups[index], groups[target]] = [groups[target], groups[index]]
  form.value.autoGroups = groups
}

function removeAutoGroup(index: number) {
  form.value.autoGroups.splice(index, 1)
}

function restoreGlobalAuto() {
  form.value.autoGroupsMode = 'inherit'
  form.value.autoGroups = []
}

function close() {
  emit('update:modelValue', false)
}

async function save() {
  const data = form.value
  if (!data.name.trim()) {
    toast.error('请填写密钥名称')
    return
  }
  if (data.group === 'auto' && data.autoGroupsMode === 'custom') {
    if (!data.autoGroups.length) {
      toast.error('请至少选择一个自动分组，或恢复全局 Auto 设置')
      return
    }
    if (data.autoGroups.length > props.maxAutoGroups) {
      toast.error(`最多选择 ${props.maxAutoGroups} 个自动分组`)
      return
    }
  }
  if (!data.unlimitedQuota && (!Number.isFinite(data.remainQuotaDisplay) || data.remainQuotaDisplay < 0)) {
    toast.error('额度必须大于或等于 0')
    return
  }
  if (!isUpdate.value && (!Number.isInteger(data.tokenCount) || data.tokenCount < 1)) {
    toast.error('生成数量必须至少为 1')
    return
  }

  saving.value = true
  try {
    const base = toPayload({ ...data, name: data.name.trim() }, props.quotaConfig)

    if (props.record) {
      await api.put('/api/token/', { ...base, id: props.record.id })
      toast.success('API 密钥已更新')
    } else {
      const count = data.tokenCount || 1
      let successCount = 0
      for (let index = 0; index < count; index++) {
        const name = index === 0
          ? base.name
          : `${base.name}-${Math.random().toString(36).slice(2, 8)}`
        const result = await api.post<{ success?: boolean; message?: string }>('/api/token/', {
          ...base,
          name,
        })
        if (result?.success === false) throw new Error(result.message || '创建失败')
        successCount++
      }
      toast.success(`已创建 ${successCount} 个 API 密钥`)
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
    description="控制密钥的额度、有效期、分组与模型访问范围"
    width="620px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="py-10 text-center text-sm text-muted-foreground">加载中…</div>
    <div v-else class="space-y-5">
      <section class="space-y-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">基本信息</h3>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">名称</label>
          <AppInput v-model="form.name" placeholder="例如：生产环境 / 本地调试" />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium">分组</label>
          <AppSelect :model-value="form.group" :options="groupOptions" @update:model-value="watchGroup" />
          <p v-if="form.group === 'auto'" class="text-[11px] text-muted-foreground">
            auto 分组会按配置在多个分组间自动选择，可开启跨分组重试。
          </p>
        </div>

        <div v-if="form.group === 'auto'" class="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
          <div class="flex items-center gap-2">
            <label class="flex cursor-pointer items-center gap-2 text-xs">
              <input v-model="form.autoGroupsMode" type="radio" value="inherit" class="size-3.5 accent-primary" />
              使用全局 Auto 顺序
            </label>
            <label class="flex cursor-pointer items-center gap-2 text-xs">
              <input v-model="form.autoGroupsMode" type="radio" value="custom" class="size-3.5 accent-primary" />
              自定义顺序
            </label>
          </div>

          <template v-if="form.autoGroupsMode === 'custom'">
            <div class="flex items-center gap-2">
              <AppSelect v-model="customGroupInput" :options="autoGroupOptions" placeholder="选择分组" size="sm" />
              <AppButton size="sm" variant="outline" @click="addAutoGroup">
                <Plus class="size-3.5" /> 添加
              </AppButton>
            </div>
            <div class="space-y-1">
              <div v-for="(group, index) in form.autoGroups" :key="group" class="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5">
                <span class="w-5 text-[11px] text-muted-foreground">{{ index + 1 }}</span>
                <span class="flex-1 truncate text-xs">{{ group }}</span>
                <AppButton variant="ghost" size="icon" :disabled="index === 0" title="上移" @click="moveAutoGroup(index, -1)">
                  <ChevronUp class="size-3.5" />
                </AppButton>
                <AppButton variant="ghost" size="icon" :disabled="index === form.autoGroups.length - 1" title="下移" @click="moveAutoGroup(index, 1)">
                  <ChevronDown class="size-3.5" />
                </AppButton>
                <AppButton variant="ghost" size="icon" title="移除" @click="removeAutoGroup(index)">
                  <X class="size-3.5" />
                </AppButton>
              </div>
            </div>
            <button type="button" class="text-[11px] text-primary hover:underline" @click="restoreGlobalAuto">
              恢复全局 Auto 顺序
            </button>
          </template>

          <div class="flex items-center justify-between">
            <span class="text-xs">跨分组重试</span>
            <AppSwitch v-model="form.crossGroupRetry" />
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">额度与有效期</h3>

        <div class="flex items-center justify-between rounded-lg border border-border px-3 py-2">
          <div>
            <p class="text-xs font-medium">无限额度</p>
            <p class="text-[11px] text-muted-foreground">不限制该密钥可消耗的额度</p>
          </div>
          <AppSwitch v-model="form.unlimitedQuota" />
        </div>

        <div v-if="!form.unlimitedQuota" class="space-y-1.5">
          <label class="text-xs font-medium">初始额度（{{ unitLabel }}）</label>
          <AppInput v-model.number="form.remainQuotaDisplay" type="number" min="0" :step="unitLabel === 'Tokens' ? 1 : 0.01" />
        </div>

        <div v-if="!isUpdate" class="space-y-1.5">
          <label class="text-xs font-medium">生成数量</label>
          <AppInput v-model.number="form.tokenCount" type="number" min="1" step="1" />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium">过期时间</label>
          <AppInput v-model="expiryLocal" type="datetime-local" />
          <div class="flex flex-wrap gap-1.5 pt-1">
            <AppButton size="sm" variant="outline" @click="setExpiry(0, 0, 0)">永不过期</AppButton>
            <AppButton size="sm" variant="outline" @click="setExpiry(0, 0, 1)">1 小时</AppButton>
            <AppButton size="sm" variant="outline" @click="setExpiry(0, 1, 0)">1 天</AppButton>
            <AppButton size="sm" variant="outline" @click="setExpiry(1, 0, 0)">1 个月</AppButton>
          </div>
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
        <div v-if="showAdvanced" class="space-y-4 p-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">模型限制</label>
            <p class="text-[11px] text-muted-foreground">不选表示不限制；选择后该密钥只能访问勾选的模型。</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="model in form.modelLimits"
                :key="model"
                type="button"
                class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[11px] text-primary"
                @click="toggleModel(model)"
              >
                {{ model }} <X class="size-3" />
              </button>
            </div>
            <AppInput v-model="modelSearch" size="sm" placeholder="搜索模型" />
            <div class="max-h-40 overflow-y-auto rounded-lg border border-border">
              <button
                v-for="model in filteredModels"
                :key="model"
                type="button"
                class="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                @click="toggleModel(model)"
              >
                <span class="truncate">{{ model }}</span>
                <span v-if="form.modelLimits.includes(model)" class="text-primary">✓</span>
              </button>
              <p v-if="!filteredModels.length" class="px-2.5 py-3 text-center text-[11px] text-muted-foreground">
                没有匹配的模型
              </p>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium">IP 白名单（每行一个，支持 CIDR）</label>
            <AppTextarea v-model="form.allowIps" :rows="3" placeholder="留空表示不限制" />
            <p class="text-[11px] text-muted-foreground">
              IP 可能被伪造，请配合网关或 CDN 使用，不要过度依赖此限制。
            </p>
          </div>

          <div class="flex items-center justify-between">
            <div>
              <p class="text-xs font-medium">允许查询额度</p>
              <p class="text-[11px] text-muted-foreground">允许使用该密钥查询账户剩余额度</p>
            </div>
            <AppSwitch v-model="form.allowUserQuotaQuery" />
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">取消</AppButton>
      <AppButton :loading="saving" :disabled="loading" @click="save">
        {{ isUpdate ? '保存修改' : '创建密钥' }}
      </AppButton>
    </template>
  </AppDrawer>
</template>
