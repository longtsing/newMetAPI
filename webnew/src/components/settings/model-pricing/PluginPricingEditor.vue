<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle, Copy, Trash2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppSwitch from '@/components/ui/AppSwitch.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import {
  DEFAULT_TOKEN_BILLING_EXPR,
  type PluginVariant,
  type PricingMode,
  variantStatus,
} from '@/lib/model-pricing'

const props = withDefaults(
  defineProps<{
    modelName: string
    variants: PluginVariant[]
    expressions: Record<string, string>
    modelExpression: string
    mode: PricingMode
    editable?: boolean
    models?: string[]
    focusPlugin?: string
  }>(),
  { editable: true, models: () => [], focusPlugin: '' }
)

const emit = defineEmits<{
  (event: 'update:expressions', value: Record<string, string>): void
  (event: 'copy-from', source: string): void
  (event: 'focus-plugin', plugin: string): void
}>()

const selected = ref('__model__')
const copySource = ref('')

const usesExpression = computed(() => props.mode === 'tiered_expr')

watch(
  () => props.focusPlugin,
  (plugin) => {
    if (plugin) selected.value = plugin
  },
  { immediate: true }
)

function taskFields(variant: PluginVariant): [string, Record<string, unknown>][] {
  const schema = variant.usage_schema ?? {}
  return Object.entries(schema)
    .filter(([, field]) => {
      const value = field as Record<string, unknown> | undefined
      return Boolean(value && value.type === 'number' && value.unit)
    })
    .map(([key, value]) => [key, value as Record<string, unknown>] as [string, Record<string, unknown>])
    .sort(([left], [right]) => left.localeCompare(right))
}

/** 依据表达式内容近似判断插件能否求值。 */
function expressionCompatible(
  expression: string,
  variant: PluginVariant,
  useModelExpression = false
): boolean | undefined {
  if (!expression.trim()) return false
  const tokenStyle = /\b(p|c|p_cache|c_cache|image_count|messages)\b/.test(expression)
  const fixed = /\bfixed\s*\(/.test(expression)
  const usageKeys = [...expression.matchAll(/\bu\s*\(\s*"([^"]+)"/g)].map((match) => match[1])
  const unknownKey = usageKeys.some(
    (key) => !Object.prototype.hasOwnProperty.call(variant.usage_schema ?? {}, key)
  )
  if (tokenStyle || fixed || unknownKey) return false
  if (useModelExpression && variant.relay && !/\bu\s*\(/.test(expression)) return false
  // 无法静态确认时交给后端保存时校验。
  if (!usageKeys.length && !/\btier\s*\(/.test(expression)) return undefined
  return true
}

const incompatible = computed(() =>
  props.variants.filter((variant) => {
    if (variant.stale || !usesExpression.value || props.expressions[variant.plugin_key]) {
      return false
    }
    const compatible = expressionCompatible(props.modelExpression, variant, true)
    if (compatible !== undefined) return !compatible
    return props.modelExpression === variant.effective && !variant.compatible
  })
)

function defaultExpression(variant: PluginVariant): string {
  const fields = taskFields(variant)
  if (!fields.length) return 'tier("base", 0)'
  return `tier("base", u("${fields[0][0]}") * 0)`
}

function setSeparate(plugin: string, enabled: boolean) {
  const next = { ...props.expressions }
  if (!enabled) delete next[plugin]
  else {
    const variant = props.variants.find((item) => item.plugin_key === plugin)
    const compatible = variant
      ? expressionCompatible(props.modelExpression, variant, true)
      : false
    next[plugin] =
      usesExpression.value && compatible
        ? props.modelExpression || defaultExpression(variant!)
        : variant
          ? defaultExpression(variant)
          : DEFAULT_TOKEN_BILLING_EXPR
  }
  emit('update:expressions', next)
}

function setExpression(plugin: string, expression: string) {
  emit('update:expressions', { ...props.expressions, [plugin]: expression })
}

function removeExpression(plugin: string) {
  const next = { ...props.expressions }
  delete next[plugin]
  emit('update:expressions', next)
}

function copyFrom() {
  if (!copySource.value) return
  emit('copy-from', copySource.value)
  copySource.value = ''
}

function usageInsertHint(field: string): string {
  return `插入 u("${field}")`
}

function appendUsage(plugin: string, field: string) {
  const current = props.expressions[plugin] ?? ''
  setExpression(plugin, `${current} u("${field}") * 0`.trim())
}

function unitOf(field: Record<string, unknown>): string {
  return String(field.unit ?? '')
}
</script>

<template>
  <div v-if="variants.length" class="space-y-3">
    <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
      <span class="text-xs font-medium">计费来源</span>
      <div class="flex flex-wrap gap-1">
        <button
          v-for="tab in [
            { key: '__model__', label: '默认价格' },
            ...variants.map((variant) => ({ key: variant.plugin_key, label: variant.plugin_name })),
          ]"
          :key="tab.key"
          class="rounded-md px-2 py-1 text-[11px] transition-colors"
          :class="
            selected === tab.key
              ? 'bg-primary text-primary-foreground'
              : 'bg-background text-muted-foreground hover:text-foreground'
          "
          @click="selected = tab.key; emit('focus-plugin', tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <div v-if="selected === '__model__'" class="space-y-3">
      <div
        v-if="incompatible.length"
        class="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5 text-xs"
      >
        <p class="flex items-center gap-1.5 font-medium text-warning">
          <AlertTriangle class="size-3.5" /> 模型级表达式无法被以下插件求值
        </p>
        <p class="mt-1 text-muted-foreground">
          为它们单独配置价格后再保存，或改用兼容的计费表达式。
        </p>
        <div class="mt-2 flex flex-wrap gap-2">
          <AppButton
            v-for="variant in incompatible"
            :key="variant.plugin_key"
            size="sm"
            variant="link"
            @click="selected = variant.plugin_key"
          >
            {{ variant.plugin_name }}
          </AppButton>
        </div>
      </div>
      <slot />
    </div>

    <template v-else>
      <div
        v-for="variant in variants.filter((item) => item.plugin_key === selected)"
        :key="variant.plugin_key"
        class="space-y-3"
      >
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-medium">{{ variant.plugin_name }}</span>
          <span
            class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
            :class="variant.stale ? 'text-destructive' : variant.compatible ? '' : 'text-warning'"
          >
            {{ variantStatus(variant) }}
          </span>
          <span v-if="variant.relay" class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            同时转发该模型
          </span>
        </div>

        <div v-if="variant.stale" class="space-y-2 rounded-lg border border-dashed border-border p-3 text-xs">
          <p class="text-muted-foreground">该插件已不再提供此模型，可移除已保存的价格。</p>
          <code
            v-if="expressions[variant.plugin_key]"
            class="block max-h-40 overflow-auto rounded border bg-muted/30 p-2 text-[11px] break-all whitespace-pre-wrap"
          >{{ expressions[variant.plugin_key] }}</code>
          <AppButton
            v-if="expressions[variant.plugin_key] && editable"
            size="sm"
            variant="outline"
            @click="removeExpression(variant.plugin_key)"
          >
            <Trash2 class="size-3.5" /> 移除保存的价格
          </AppButton>
        </div>

        <template v-else>
          <label class="flex items-start gap-2 rounded-lg border border-border px-3 py-2.5">
            <AppSwitch
              :model-value="Boolean(expressions[variant.plugin_key])"
              :disabled="!editable"
              @update:model-value="setSeparate(variant.plugin_key, $event)"
            />
            <span class="min-w-0 flex-1">
              <span class="block text-xs font-medium">为此插件单独设置价格</span>
              <span class="mt-0.5 block text-[11px] text-muted-foreground">
                {{
                  expressions[variant.plugin_key]
                    ? '关闭后恢复继承模型级定价'
                    : usesExpression
                      ? '默认继承模型级表达式'
                      : '当前模型按次/按 Token 计费，插件任务需单独配置'
                }}
              </span>
            </span>
          </label>

          <div
            v-if="!expressions[variant.plugin_key] && expressionCompatible(modelExpression, variant, true) === false"
            class="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[11px] text-warning"
          >
            未配置：模型级价格无法为该插件的任务计费，请开启单独设置并填写表达式。
          </div>
          <div
            v-if="expressions[variant.plugin_key] && expressionCompatible(expressions[variant.plugin_key], variant) === false"
            class="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[11px] text-destructive"
          >
            表达式不兼容：不要使用固定价格、Token 变量或未声明的 u() 字段。
          </div>

          <div v-if="expressions[variant.plugin_key]" class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium">插件计费表达式</label>
              <AppButton
                v-if="editable"
                size="sm"
                variant="ghost"
                @click="setExpression(variant.plugin_key, defaultExpression(variant))"
              >
                重置为默认
              </AppButton>
            </div>
            <AppTextarea
              :model-value="expressions[variant.plugin_key]"
              :rows="4"
              class="font-mono text-[11px]"
              :disabled="!editable"
              placeholder='tier("base", u("seconds") * 0.01)'
              @update:model-value="setExpression(variant.plugin_key, $event)"
            />
            <div v-if="Object.keys(variant.usage_schema ?? {}).length" class="flex flex-wrap gap-1">
              <button
                v-for="[field, definition] in taskFields(variant)"
                :key="field"
                class="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                :title="usageInsertHint(field)"
                @click="appendUsage(variant.plugin_key, field)"
              >
                u("{{ field }}") · {{ unitOf(definition) }}
              </button>
            </div>
          </div>
          <code
            v-else-if="usesExpression && modelExpression"
            class="block max-h-40 overflow-auto rounded-lg border bg-muted/30 p-3 text-[11px] break-all whitespace-pre-wrap"
          >{{ modelExpression }}</code>
        </template>
      </div>

      <div v-if="models.length" class="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
        <select
          v-model="copySource"
          class="h-8 min-w-40 rounded-lg border border-input bg-background px-2 text-xs"
        >
          <option value="">选择复制来源模型</option>
          <option v-for="model in models.filter((item) => item !== modelName)" :key="model" :value="model">
            {{ model }}
          </option>
        </select>
        <AppButton size="sm" variant="outline" :disabled="!copySource || !editable" @click="copyFrom">
          <Copy class="size-3.5" /> 复制来源定价
        </AppButton>
      </div>
    </template>
  </div>
</template>
