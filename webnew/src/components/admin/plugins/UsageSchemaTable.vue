<script setup lang="ts">
import { computed } from 'vue'
import { Copy } from 'lucide-vue-next'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppButton from '@/components/ui/AppButton.vue'
import { toast } from '@/lib/toast'

type Localized = string | Record<string, string> | undefined

type UsageField = {
  type?: string
  unit?: string
  unitLabel?: Localized
  enum?: string[]
  enumLabels?: Record<string, Localized>
  description?: Localized
  required?: boolean
  default?: unknown
  minimum?: number
  maximum?: number
  min?: number
  max?: number
}

type UsageExample = { label: string; facts: Record<string, unknown> }

const props = defineProps<{
  schema: Record<string, unknown>
  examples?: UsageExample[] | null
  models?: string[] | null
}>()

function localized(value: Localized, lang = 'zh'): string {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value[lang] ?? value.zh ?? value.en ?? Object.values(value)[0] ?? ''
}

function field(name: string): UsageField {
  const value = props.schema[name]
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UsageField) : {}
}

const entries = computed(() => Object.keys(props.schema ?? {}).sort((a, b) => a.localeCompare(b)))

function typeLabel(name: string): string {
  const item = field(name)
  if (item.type === 'boolean') return '布尔'
  if (item.enum?.length) return '枚举'
  if (item.type === 'number' || item.type === 'integer') return '数字'
  return item.type ? String(item.type) : '—'
}

function unitLabel(name: string): string {
  const item = field(name)
  const label = localized(item.unitLabel)
  if (label) return label
  return item.unit === 'second' ? '秒' : item.unit === 'count' ? '次' : item.unit === 'token' ? 'token' : item.unit === 'credit' ? '积分' : ''
}

function rangeLabel(name: string): string {
  const item = field(name)
  if (item.enum?.length) {
    return item.enum
      .map((value) => {
        const label = localized(item.enumLabels?.[value])
        return label && label !== value ? `${value} → ${label}` : value
      })
      .join('、')
  }
  const minimum = item.minimum ?? item.min
  const maximum = item.maximum ?? item.max
  if (minimum !== undefined && maximum !== undefined) return `${minimum} ~ ${maximum}`
  if (minimum !== undefined) return `≥ ${minimum}`
  if (maximum !== undefined) return `≤ ${maximum}`
  return '—'
}

function defaultLabel(name: string): string {
  const item = field(name)
  if (item.default === undefined) return '—'
  return typeof item.default === 'object' ? JSON.stringify(item.default) : String(item.default)
}

function sampleValue(name: string): unknown {
  const item = field(name)
  if (item.default !== undefined) return item.default
  if (item.enum?.length) return item.enum[0]
  if (item.type === 'boolean') return true
  if (item.type === 'number' || item.type === 'integer') return item.minimum ?? item.min ?? 1
  return ''
}

const exampleJson = computed(() => {
  if (props.examples?.length) {
    return JSON.stringify(
      props.examples.map((example) => ({ label: example.label, facts: example.facts })),
      null,
      2
    )
  }
  const sample: Record<string, unknown> = {}
  for (const name of entries.value) sample[name] = sampleValue(name)
  return JSON.stringify(sample, null, 2)
})

async function copyExample() {
  try {
    await navigator.clipboard.writeText(exampleJson.value)
    toast.success('示例已复制')
  } catch {
    toast.error('复制失败')
  }
}
</script>

<template>
  <div class="space-y-2">
    <div v-if="models?.length" class="flex flex-wrap gap-1">
      <AppBadge v-for="model in models.slice(0, 40)" :key="model" variant="outline" class="font-mono text-[10px]">
        {{ model }}
      </AppBadge>
      <span v-if="models.length > 40" class="text-[10px] text-muted-foreground">等 {{ models.length }} 个模型</span>
    </div>
    <div class="flex justify-end">
      <AppButton variant="ghost" size="sm" @click="copyExample"><Copy class="size-3.5" /> 复制示例</AppButton>
    </div>
    <div class="overflow-x-auto rounded-lg border border-border">
      <table class="w-full min-w-[640px] text-left text-xs">
        <thead class="bg-muted/50 text-[11px] text-muted-foreground">
          <tr>
            <th class="px-3 py-2 font-medium">参数名</th>
            <th class="px-3 py-2 font-medium">类型</th>
            <th class="px-3 py-2 font-medium">必填</th>
            <th class="px-3 py-2 font-medium">默认值</th>
            <th class="px-3 py-2 font-medium">说明</th>
            <th class="px-3 py-2 font-medium">枚举 / 范围</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="name in entries" :key="name" class="border-t border-border/60 align-top">
            <td class="max-w-52 break-all px-3 py-2 font-mono">{{ name }}</td>
            <td class="whitespace-nowrap px-3 py-2">
              {{ typeLabel(name) }}
              <span v-if="unitLabel(name)" class="text-muted-foreground"> · {{ unitLabel(name) }}</span>
            </td>
            <td class="whitespace-nowrap px-3 py-2">
              <span v-if="field(name).required" class="text-primary">是</span>
              <span v-else class="text-muted-foreground">否</span>
            </td>
            <td class="max-w-40 break-all px-3 py-2 font-mono text-[11px]">{{ defaultLabel(name) }}</td>
            <td class="min-w-48 px-3 py-2 leading-relaxed">{{ localized(field(name).description) || '—' }}</td>
            <td class="max-w-56 break-all px-3 py-2 font-mono text-[11px]">{{ rangeLabel(name) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!entries.length" class="py-6 text-center text-xs text-muted-foreground">暂无计费参数定义</p>
  </div>
</template>
