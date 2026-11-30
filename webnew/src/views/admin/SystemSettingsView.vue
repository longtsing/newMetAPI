<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { RotateCcw, Save } from 'lucide-vue-next'

import ModelPricingSettings from '@/components/settings/model-pricing/ModelPricingSettings.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { api } from '@/lib/api'
import { SETTING_GROUPS, findSettingSection, type SettingField } from '@/lib/settings-schema'
import { toast, toastFromError } from '@/lib/toast'
import { useSystemStore } from '@/stores/system'

const system = useSystemStore()

const ALL_FIELDS = new Map<string, SettingField>()
SETTING_GROUPS.forEach((group) =>
  group.sections.forEach((item) =>
    item.fields.forEach((field) => ALL_FIELDS.set(field.key, field)),
  ),
)

interface OptionItem {
  key: string
  value: string
}

const route = useRoute()
const router = useRouter()

const baseline = ref<Record<string, string>>({})
const draft = ref<Record<string, unknown>>({})
const loading = ref(false)
const saving = ref(false)
const expanded = ref<string>(String(route.params.group ?? 'site'))

const groupId = computed(() => String(route.params.group ?? 'site'))
const sectionId = computed(() => String(route.params.section ?? ''))
const current = computed(() => findSettingSection(groupId.value, sectionId.value))
const currentGroup = computed(() => current.value.group)
const currentSection = computed(() => current.value.section)
const isModelPricing = computed(
  () => groupId.value === 'billing' && sectionId.value === 'model-pricing'
)
const modelPricingDirty = ref(false)

function parseValue(field: SettingField, raw: string | undefined): unknown {
  const value = raw ?? ''
  if (field.type === 'switch') return value === 'true' || value === '1'
  if (field.type === 'number') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  if (field.type === 'json') {
    if (!value.trim()) return ''
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

function serializeValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function isFieldDirty(field: SettingField): boolean {
  const value = draft.value[field.key]
  const raw = baseline.value[field.key] ?? ''
  if (field.type === 'json') {
    try {
      return JSON.stringify(value) !== JSON.stringify(JSON.parse(raw))
    } catch {
      return serializeValue(value) !== raw
    }
  }
  if (field.type === 'number') return Number(value) !== Number(raw)
  if (field.type === 'switch') return (value === true) !== (raw === 'true' || raw === '1')
  return strValue(field) !== raw
}

function initDraft() {
  const next: Record<string, unknown> = {}
  for (const group of SETTING_GROUPS) {
    for (const item of group.sections) {
      for (const field of item.fields) {
        next[field.key] = parseValue(field, baseline.value[field.key])
      }
    }
  }
  draft.value = next
}

function valueOf(field: SettingField) {
  return draft.value[field.key]
}

function setValue(field: SettingField, value: unknown) {
  draft.value = { ...draft.value, [field.key]: value }
}

const dirtyKeys = computed(() =>
  currentSection.value.fields.filter((field) => isFieldDirty(field)).map((field) => field.key),
)

const dirtyCount = computed(() => {
  let count = 0
  for (const group of SETTING_GROUPS) {
    for (const item of group.sections) {
      for (const field of item.fields) {
        if (isFieldDirty(field)) count += 1
      }
    }
  }
  return count
})

function boolValue(field: SettingField): boolean {
  return draft.value[field.key] === true
}

function strValue(field: SettingField): string {
  const value = draft.value[field.key]
  return typeof value === 'string' ? value : serializeValue(value)
}

function numValue(field: SettingField): number {
  const value = draft.value[field.key]
  return typeof value === 'number' ? value : Number(value) || 0
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success: boolean; data?: OptionItem[] }>('/api/option/')
    const map: Record<string, string> = {}
    ;(Array.isArray(res.data) ? res.data : []).forEach((item) => {
      map[item.key] = item.value
    })
    baseline.value = map
    initDraft()
  } catch (error) {
    toastFromError(error, '加载系统设置失败')
  } finally {
    loading.value = false
  }
}

function reset() {
  initDraft()
  toast.success('已还原为已保存的配置')
}

async function save() {
  const fields = currentSection.value.fields.filter((field) => dirtyKeys.value.includes(field.key))
  if (!fields.length) {
    toast.info('没有需要保存的更改')
    return
  }
  const systemName = fields.find((field) => field.key === 'SystemName')
  if (systemName && !String(draft.value.SystemName ?? '').trim()) {
    toast.error('系统名称不能为空')
    return
  }
  saving.value = true
  try {
    for (const field of fields) {
      const value = serializeValue(draft.value[field.key])
      await api.put('/api/option/', { key: field.key, value })
      baseline.value = { ...baseline.value, [field.key]: value }
    }
    // 货币/站点等配置会改变全局展示，保存后立即刷新 status，避免当前会话仍用旧值
    await system.load(true)
    toast.success(`已保存 ${fields.length} 项配置`)
  } catch (error) {
    toastFromError(error, '保存失败，请检查配置格式后重试')
    await load()
  } finally {
    saving.value = false
  }
}

function isDirty(key: string) {
  const field = ALL_FIELDS.get(key)
  return field ? isFieldDirty(field) : false
}

function navigate(group: string, section?: string) {
  const target = { name: 'system-settings', params: { group, section: section ?? '' } }
  const current = route.params.group === group && (route.params.section ?? '') === (section ?? '')
  if (current) return
  if (
    (dirtyKeys.value.length || modelPricingDirty.value) &&
    !window.confirm('当前有未保存的更改，离开将丢失这些更改。确定继续吗？')
  ) {
    return
  }
  expanded.value = group
  router.push(target)
}

watch(
  () => [route.params.group, route.params.section],
  () => {
    expanded.value = groupId.value
    // 离开模型计费后，新面板的脏标记随组件销毁而丢失，需在此复位。
    if (!isModelPricing.value) modelPricingDirty.value = false
  },
)

const unwatchLeave = router.beforeEach((to, from, next) => {
  if (
    from.name === 'system-settings' &&
    to.name !== 'system-settings' &&
    (dirtyKeys.value.length || modelPricingDirty.value)
  ) {
    if (!window.confirm('当前有未保存的更改，离开将丢失这些更改。确定继续吗？')) {
      next(false)
      return
    }
  }
  next()
})
onMounted(load)
onBeforeUnmount(() => unwatchLeave())
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      :title="currentSection.title"
      :description="
        isModelPricing
          ? `${currentGroup.title} · 模型定价（4 个管理页签）`
          : `${currentGroup.title} · 共 ${currentSection.fields.length} 项配置`
      "
      :icon="currentGroup.icon"
    >
      <template #actions>
        <span v-if="dirtyCount || modelPricingDirty" class="text-[11px] text-warning">
          {{ isModelPricing ? '模型定价有未保存的更改' : `${dirtyCount} 项未保存` }}
        </span>
        <template v-if="!isModelPricing">
          <AppButton size="sm" variant="outline" :disabled="!dirtyKeys.length || saving" @click="reset">
            <RotateCcw class="size-3.5" /> 重置
          </AppButton>
          <AppButton size="sm" :loading="saving" :disabled="!dirtyKeys.length" @click="save">
            <Save class="size-3.5" /> 保存更改
          </AppButton>
        </template>
      </template>
    </PageHeader>

    <!-- 分组标签：直接使用顶部横向标签，避免与控制台侧栏形成双重导航 -->
    <div class="card-surface p-2">
      <div class="flex flex-wrap items-center gap-1">
        <button
          v-for="group in SETTING_GROUPS"
          :key="group.id"
          class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors"
          :class="
            group.id === groupId
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          "
          @click="navigate(group.id)"
        >
          <component :is="group.icon" class="size-3.5 shrink-0" />
          <span class="whitespace-nowrap">{{ group.title }}</span>
          <span
            v-if="group.sections.some((section) => section.fields.some((field) => isDirty(field.key)))"
            class="size-1.5 rounded-full bg-warning"
          />
        </button>
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-1 border-t border-border pt-2">
        <button
          v-for="item in currentGroup.sections"
          :key="item.id"
          class="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors"
          :class="
            item.id === currentSection.id
              ? 'bg-primary/10 font-medium text-primary'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          "
          @click="navigate(groupId, item.id)"
        >
          <span class="whitespace-nowrap">{{ item.title }}</span>
          <span
            v-if="item.fields.some((field) => isDirty(field.key))"
            class="size-1.5 rounded-full bg-warning"
          />
        </button>
      </div>
    </div>

    <!-- 模型计费：独立的管理面板，替代原来的裸 JSON 字段渲染 -->
    <ModelPricingSettings
      v-if="isModelPricing"
      @dirty-change="modelPricingDirty = $event"
    />

    <section v-else class="card-surface p-5">
        <div v-if="loading" class="py-16 text-center text-xs text-muted-foreground">正在加载配置…</div>
        <template v-else>
          <div class="mb-5 flex flex-col gap-1 border-b border-border pb-4">
            <h2 class="text-base font-semibold">{{ currentSection.title }}</h2>
            <p class="text-xs text-muted-foreground">
              修改后点击右上角「保存更改」，系统仅提交发生变化的配置项。
            </p>
          </div>

          <form class="grid gap-x-5 gap-y-6 lg:grid-cols-2" @submit.prevent="save">
            <template v-for="field in currentSection.fields" :key="field.key">
              <div
                class="min-w-0"
                :class="[
                  field.type === 'switch' || field.type === 'textarea' || field.type === 'json'
                    ? 'lg:col-span-2'
                    : '',
                  field.type === 'switch'
                    ? 'flex items-center justify-between gap-4 rounded-lg border border-border/60 px-3 py-2.5'
                    : 'space-y-1.5',
                ]"
              >
                <template v-if="field.type === 'switch'">
                  <div class="min-w-0">
                    <p class="text-sm font-medium">{{ field.label }}</p>
                    <p v-if="field.desc" class="mt-0.5 text-xs text-muted-foreground">{{ field.desc }}</p>
                  </div>
                  <AppSwitch
                    :model-value="boolValue(field)"
                    @update:model-value="setValue(field, $event)"
                  />
                </template>
                <template v-else>
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">{{ field.label }}</label>
                    <span v-if="isDirty(field.key)" class="size-1.5 rounded-full bg-warning" />
                  </div>
                  <AppSelect
                    v-if="field.type === 'select'"
                    :model-value="strValue(field)"
                    :options="field.options ?? []"
                    @update:model-value="setValue(field, $event)"
                  />
                  <AppTextarea
                    v-else-if="field.type === 'textarea' || field.type === 'json'"
                    :model-value="strValue(field)"
                    :rows="field.rows ?? 4"
                    :placeholder="field.placeholder"
                    :class="field.type === 'json' ? 'font-mono text-xs' : ''"
                    @update:model-value="setValue(field, $event)"
                  />
                  <AppInput
                    v-else-if="field.type === 'number'"
                    :model-value="numValue(field)"
                    type="number"
                    @update:model-value="setValue(field, Number($event))"
                  />
                  <AppInput
                    v-else
                    :model-value="strValue(field)"
                    :placeholder="field.placeholder"
                    @update:model-value="setValue(field, $event)"
                  />
                  <p v-if="field.desc" class="text-xs leading-relaxed text-muted-foreground">
                    {{ field.desc }}
                  </p>
                </template>
              </div>
            </template>
          </form>

          <p class="mt-6 border-t border-border pt-4 text-[11px] leading-relaxed text-muted-foreground">
            配置说明：修改后即时写入后端配置项；部分运行参数需要重启服务才能生效。计费倍率修改后请同步核对模型广场展示。
          </p>
        </template>
      </section>
  </div>
</template>
