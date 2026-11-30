<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'

export interface SyncConflictItem {
  model: string
  source: string
  current: string
  upstream: string
  final: string
  note?: string
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    items: SyncConflictItem[]
    summary?: string
    loading?: boolean
  }>(),
  { summary: '', loading: false }
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'confirm'): void
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
</script>

<template>
  <AppDialog
    v-model="open"
    title="确认价格同步变更"
    description="请核对来源、当前价格与即将写入的价格，确认后应用。"
    size="lg"
  >
    <div class="space-y-3">
      <p v-if="summary" class="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        {{ summary }}
      </p>
      <div
        class="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[11px] text-warning"
      >
        <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
        应用后将覆盖所选模型的现有定价（使用 expected_version 做并发校验），请确认无误。
      </div>
      <div class="max-h-[46vh] overflow-y-auto rounded-lg border border-border">
        <table class="w-full min-w-[680px] border-collapse text-[11px]">
          <thead class="sticky top-0 bg-[var(--table-header)] text-muted-foreground">
            <tr>
              <th class="px-2 py-2 text-left font-medium">模型</th>
              <th class="px-2 py-2 text-left font-medium">来源</th>
              <th class="px-2 py-2 text-left font-medium">当前</th>
              <th class="px-2 py-2 text-left font-medium">上游</th>
              <th class="px-2 py-2 text-left font-medium">最终写入</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.model" class="border-t border-border/70 align-top">
              <td class="max-w-40 px-2 py-2 font-mono break-all">{{ item.model }}</td>
              <td class="px-2 py-2">{{ item.source }}</td>
              <td class="max-w-52 px-2 py-2 break-all text-muted-foreground">{{ item.current }}</td>
              <td class="max-w-52 px-2 py-2 break-all text-muted-foreground">{{ item.upstream }}</td>
              <td class="max-w-52 px-2 py-2 break-all">
                <p class="font-mono">{{ item.final }}</p>
                <p v-if="item.note" class="mt-1 text-warning">{{ item.note }}</p>
              </td>
            </tr>
            <tr v-if="!items.length">
              <td colspan="5" class="px-3 py-10 text-center text-muted-foreground">没有需要确认的变更。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <template #footer>
      <AppButton variant="outline" @click="open = false">取消</AppButton>
      <AppButton :loading="loading" @click="emit('confirm')">确认应用</AppButton>
    </template>
  </AppDialog>
</template>
