<script setup lang="ts">
import { computed, ref } from 'vue'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import {
  fieldKind,
  fieldVisible,
  localizedText,
  newConfigRow,
  type RequestPluginConfigDraft,
  type RequestPluginConfigField,
  type RequestPluginConfigRow,
  type RequestPluginConfigSchema,
  type RequestPluginFieldError,
} from './request-plugin-schema'

const props = withDefaults(defineProps<{
  schema?: RequestPluginConfigSchema
  draft: RequestPluginConfigDraft
  errors?: Record<string, RequestPluginFieldError>
  showAllErrors?: boolean
  disabled?: boolean
  models?: string[]
  lang?: string
}>(), {
  schema: undefined,
  errors: () => ({}),
  showAllErrors: false,
  disabled: false,
  models: () => [],
  lang: 'zh',
})

const emit = defineEmits<{ (event: 'change', draft: RequestPluginConfigDraft): void }>()

const touched = ref<Set<string>>(new Set())

const entries = computed(() =>
  Object.entries(props.schema?.properties ?? {}).filter(([, field]) =>
    fieldVisible(field, props.schema?.properties ?? {}, props.draft)
  )
)
const required = computed(() => new Set(props.schema?.required ?? []))

function errorFor(name: string, path = name): string | undefined {
  if (!props.showAllErrors && !touched.value.has(path)) return undefined
  const error = props.errors?.[path]
  if (!error) return undefined
  let message = error.message
  for (const [key, value] of Object.entries(error.values ?? {})) {
    message = message.replace(`{{${key}}}`, String(value))
  }
  return message
}

function update(name: string, value: unknown, path = name) {
  touched.value = new Set(touched.value).add(path)
  emit('change', { ...props.draft, [name]: value })
}

function title(field: RequestPluginConfigField): string {
  return localizedText(field.title, props.lang) || '未命名'
}

function enumOptions(field: RequestPluginConfigField) {
  return (field.enum ?? []).map((value, index) => ({
    label: localizedText(field.enumTitles?.[index], props.lang) || String(value),
    value: String(value),
  }))
}

function rows(name: string): RequestPluginConfigRow[] {
  const value = props.draft[name]
  return Array.isArray(value) ? (value as RequestPluginConfigRow[]) : []
}

function updateRow(name: string, index: number, key: string, value: unknown) {
  const next = rows(name).map((row, rowIndex) =>
    rowIndex === index ? { ...row, values: { ...row.values, [key]: value } } : row
  )
  update(name, next, `${name}.${rows(name)[index]?.key ?? index}.${key}`)
}

function addRow(name: string, field: RequestPluginConfigField) {
  const initial: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(field.items?.properties ?? {})) {
    if (item.default !== undefined) initial[key] = item.default
    else if (item.type === 'boolean') initial[key] = false
    else initial[key] = ''
  }
  update(name, [...rows(name), newConfigRow(initial)])
}

function removeRow(name: string, index: number) {
  update(name, rows(name).filter((_, rowIndex) => rowIndex !== index))
}

function moveRow(name: string, index: number, offset: -1 | 1) {
  const next = [...rows(name)]
  const target = index + offset
  if (target < 0 || target >= next.length) return
  ;[next[index], next[target]] = [next[target], next[index]]
  update(name, next)
}

function bytesAmount(name: string): string {
  const value = props.draft[name] as { amount?: string } | undefined
  return value?.amount ?? ''
}

function bytesScale(name: string): number {
  const value = props.draft[name] as { scale?: number } | undefined
  return value?.scale ?? 1
}

function setBytes(name: string, patch: { amount?: string; scale?: number }) {
  update(name, { amount: bytesAmount(name), scale: bytesScale(name), ...patch })
}

function itemFields(field: RequestPluginConfigField): Record<string, RequestPluginConfigField> {
  if (fieldKind(field) === 'modelValues') {
    return {
      model: { type: 'string', title: '模型' },
      value: field.additionalProperties ?? { type: 'string', title: '值' },
    }
  }
  return field.items?.properties ?? {}
}

function itemOptions(field: RequestPluginConfigField) {
  return (field.enum ?? []).map((value) => ({ label: String(value), value: String(value) }))
}

function defaultText(field: RequestPluginConfigField): string {
  if (field.default === undefined) return ''
  return typeof field.default === 'object' ? JSON.stringify(field.default) : String(field.default)
}
</script>

<template>
  <div v-if="entries.length" class="divide-y divide-border rounded-xl border border-border">
    <div v-for="[name, field] in entries" :key="name" class="space-y-1.5 px-4 py-3.5">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-medium">
            {{ title(field) }}
            <span v-if="required.has(name)" class="ml-0.5 text-destructive">*</span>
          </p>
          <p v-if="localizedText(field.description, lang)" class="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {{ localizedText(field.description, lang) }}
          </p>
        </div>
        <AppButton
          v-if="fieldKind(field) === 'bytes'"
          variant="ghost"
          size="icon"
          class="shrink-0"
          :disabled="disabled"
          title="字节单位"
        />
      </div>

      <!-- 布尔 -->
      <AppSwitch
        v-if="fieldKind(field) === 'boolean'"
        :model-value="draft[name] === true"
        :disabled="disabled"
        @update:model-value="update(name, $event)"
      />

      <!-- 单选枚举 -->
      <AppSelect
        v-else-if="fieldKind(field) === 'enum'"
        :model-value="draft[name] === undefined || draft[name] === '' ? '' : String(draft[name])"
        :options="enumOptions(field)"
        :disabled="disabled"
        size="sm"
        @update:model-value="update(name, $event)"
      />

      <!-- 多选枚举 -->
      <div v-else-if="fieldKind(field) === 'enumList'" class="flex flex-wrap gap-3">
        <label
          v-for="option in enumOptions(field)"
          :key="option.value"
          class="flex items-center gap-1.5 text-xs"
        >
          <input
            type="checkbox"
            class="size-3.5 accent-primary"
            :checked="Array.isArray(draft[name]) && (draft[name] as unknown[]).map(String).includes(option.value)"
            :disabled="disabled"
            @change="(event) => {
              const current = Array.isArray(draft[name]) ? (draft[name] as unknown[]).map(String) : []
              const checked = (event.target as HTMLInputElement).checked
              const next = checked ? [...current, option.value] : current.filter((v) => v !== option.value)
              const original = (field.enum ?? []).find((v) => String(v) === option.value)
              update(name, next.map((v) => (field.enum ?? []).find((item) => String(item) === v) ?? v))
            }"
          />
          {{ option.label }}
        </label>
      </div>

      <!-- 多行文本 / 关键词 -->
      <textarea
        v-else-if="fieldKind(field) === 'textarea'"
        :value="typeof draft[name] === 'string' ? draft[name] : ''"
        :rows="field.format === 'keywords' ? 4 : 5"
        :disabled="disabled"
        class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring/30"
        :placeholder="field.format === 'keywords' ? '每行一个关键词' : ''"
        @input="update(name, ($event.target as HTMLTextAreaElement).value)"
      />

      <!-- JSON -->
      <textarea
        v-else-if="fieldKind(field) === 'json'"
        :value="typeof draft[name] === 'string' ? draft[name] : ''"
        rows="6"
        :disabled="disabled"
        class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring/30"
        placeholder="JSON"
        @input="update(name, ($event.target as HTMLTextAreaElement).value)"
      />

      <!-- 字节 -->
      <div v-else-if="fieldKind(field) === 'bytes'" class="flex items-center gap-2">
        <AppInput
          :model-value="bytesAmount(name)"
          :disabled="disabled"
          size="sm"
          class="flex-1"
          @update:model-value="setBytes(name, { amount: String($event) })"
        />
        <div class="w-20">
          <AppSelect
            :model-value="String(bytesScale(name))"
            :options="[{ label: 'B', value: '1' }, { label: 'KB', value: '1000' }, { label: 'MB', value: '1000000' }]"
            :disabled="disabled"
            size="sm"
            @update:model-value="setBytes(name, { scale: Number($event) })"
          />
        </div>
      </div>

      <!-- 数值 -->
      <AppInput
        v-else-if="fieldKind(field) === 'number'"
        :model-value="draft[name] === undefined || draft[name] === '' ? '' : String(draft[name])"
        type="number"
        :min="field.minimum"
        :max="field.maximum"
        :disabled="disabled"
        size="sm"
        @update:model-value="update(name, String($event))"
      />

      <!-- 文本 -->
      <AppInput
        v-else-if="fieldKind(field) === 'text'"
        :model-value="draft[name] === undefined || draft[name] === null ? '' : String(draft[name])"
        :type="field.format === 'password' ? 'password' : field.format === 'url' ? 'url' : 'text'"
        :disabled="disabled"
        size="sm"
        @update:model-value="update(name, $event)"
      />

      <!-- 行列表（数组对象 / 按模型取值） -->
      <div v-else-if="fieldKind(field) === 'rows' || fieldKind(field) === 'modelValues'" class="space-y-2">
        <div
          v-for="(row, index) in rows(name)"
          :key="row.key"
          class="rounded-lg border border-border bg-muted/30 p-2.5"
        >
          <div class="flex flex-wrap items-start gap-2">
            <div
              v-for="[itemName, itemField] in Object.entries(itemFields(field))"
              :key="itemName"
              class="min-w-[140px] flex-1 space-y-1"
            >
              <p class="text-[11px] text-muted-foreground">{{ localizedText(itemField.title, lang) || itemName }}</p>
              <AppSwitch
                v-if="itemField.type === 'boolean'"
                :model-value="row.values[itemName] === true"
                :disabled="disabled"
                @update:model-value="updateRow(name, index, itemName, $event)"
              />
              <AppSelect
                v-else-if="itemField.enum?.length"
                :model-value="row.values[itemName] === undefined || row.values[itemName] === '' ? '' : String(row.values[itemName])"
                :options="itemOptions(itemField)"
                :disabled="disabled"
                size="sm"
                @update:model-value="updateRow(name, index, itemName, $event)"
              />
              <AppInput
                v-else
                :model-value="row.values[itemName] === undefined || row.values[itemName] === null ? '' : String(row.values[itemName])"
                :disabled="disabled"
                size="sm"
                @update:model-value="updateRow(name, index, itemName, $event)"
              />
            </div>
            <div class="flex shrink-0 items-center gap-0.5 self-end">
              <AppButton variant="ghost" size="icon" :disabled="disabled || index === 0" title="上移" @click="moveRow(name, index, -1)">
                <span class="text-xs">↑</span>
              </AppButton>
              <AppButton variant="ghost" size="icon" :disabled="disabled || index === rows(name).length - 1" title="下移" @click="moveRow(name, index, 1)">
                <span class="text-xs">↓</span>
              </AppButton>
              <AppButton variant="ghost" size="icon" :disabled="disabled" title="删除" @click="removeRow(name, index)">
                <span class="text-xs text-destructive">✕</span>
              </AppButton>
            </div>
          </div>
          <p v-if="errorFor(name, `${name}.${row.key}.model`)" class="mt-1 text-[11px] text-destructive">
            {{ errorFor(name, `${name}.${row.key}.model`) }}
          </p>
        </div>
        <AppButton v-if="!disabled" size="sm" variant="outline" @click="addRow(name, field)">
          + 添加{{ fieldKind(field) === 'modelValues' ? '模型' : '行' }}
        </AppButton>
      </div>

      <p v-if="errorFor(name)" class="text-[11px] text-destructive">{{ errorFor(name) }}</p>
      <p v-if="defaultText(field) && draft[name] === undefined" class="text-[11px] text-muted-foreground">
        默认：{{ defaultText(field) }}
      </p>
    </div>
  </div>
  <p v-else class="rounded-lg border border-border p-4 text-sm text-muted-foreground">该插件没有可配置项。</p>
</template>
