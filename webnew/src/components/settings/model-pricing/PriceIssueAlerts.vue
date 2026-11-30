<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import {
  PRICING_ISSUE_LABELS,
  type PricingIssue,
} from '@/lib/model-pricing'

const props = withDefaults(
  defineProps<{
    issues: PricingIssue[]
    showingAttention?: boolean
    editable?: boolean
  }>(),
  { showingAttention: false, editable: true }
)

const emit = defineEmits<{
  (event: 'review'): void
  (event: 'show-all'): void
  (event: 'focus', model: string, plugin: string): void
}>()

const instructions: Record<PricingIssue['reason'], string> = {
  unconfigured: '选择该插件，为模型设置价格后保存。',
  incompatible: '选择该插件，用当前计费字段重新配置后保存。',
  stale: '选择该插件，移除已保存的价格后保存。',
}

const affected = computed(() => new Set(props.issues.map((issue) => issue.model_name)).size)
</script>

<template>
  <div v-if="issues.length" class="space-y-2">
    <div
      v-if="affected"
      role="status"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5"
    >
      <div class="min-w-0">
        <p class="flex items-center gap-1.5 text-xs font-medium text-warning">
          <AlertTriangle class="size-3.5" /> 需要更新定价的模型：{{ affected }}
        </p>
        <p class="mt-1 text-[11px] text-muted-foreground">
          以下模型缺少插件价格，或价格使用了插件已不再提供的用量字段。
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <AppButton v-if="showingAttention" size="sm" variant="outline" @click="emit('show-all')">
          显示全部模型
        </AppButton>
        <AppButton size="sm" @click="emit('review')">查看需要处理的模型</AppButton>
      </div>
    </div>

    <div class="rounded-lg border border-border bg-muted/20 px-3 py-2.5">
      <p class="text-xs font-medium">需要处理的价格</p>
      <ul class="mt-2 space-y-2">
        <li v-for="issue in issues" :key="`${issue.model_name}-${issue.plugin_key}`" class="text-[11px]">
          <p class="font-medium">
            {{ issue.model_name }} · {{ issue.plugin_name }}：{{ PRICING_ISSUE_LABELS[issue.reason] }}
          </p>
          <p class="text-muted-foreground">{{ instructions[issue.reason] }}</p>
          <AppButton
            size="sm"
            variant="link"
            :disabled="!editable"
            @click="emit('focus', issue.model_name, issue.plugin_key)"
          >
            定位到该模型
          </AppButton>
        </li>
      </ul>
    </div>
  </div>
</template>
