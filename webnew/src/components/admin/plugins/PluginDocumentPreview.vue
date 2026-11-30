<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { FileText } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import type { MarketplacePlugin } from './marketplace'
import { fetchPluginDocument, type PluginDocument } from './plugin-document'

const props = defineProps<{
  indexUrl: string
  plugin: MarketplacePlugin
  version: string
  kind: 'README' | 'CHANGELOG'
  language?: string
}>()

const document = ref<PluginDocument | null>(null)
const loading = ref(false)
const error = ref('')
let controller: AbortController | null = null

async function load() {
  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  loading.value = true
  error.value = ''
  document.value = null
  try {
    document.value = await fetchPluginDocument({
      indexUrl: props.indexUrl,
      plugin: props.plugin,
      version: props.version,
      kind: props.kind,
      language: props.language ?? 'zh',
      signal,
    })
  } catch (err) {
    if (signal.aborted) return
    error.value = err instanceof Error ? err.message : '文档加载失败'
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

watch(
  () => [props.indexUrl, props.plugin.key, props.version, props.kind, props.language],
  () => void load(),
  { immediate: true }
)

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="space-y-2">
    <p v-if="loading" class="py-8 text-center text-xs text-muted-foreground">加载中…</p>
    <div v-else-if="document" class="space-y-2">
      <p v-if="document.locale === 'en' && language && language !== 'en'" class="text-[11px] text-muted-foreground">
        当前语言暂无文档，显示英文版本。
      </p>
      <div class="rich-content max-h-72 overflow-y-auto rounded-lg border border-border bg-muted/20 p-4 text-sm" v-html="document.html" />
    </div>
    <div v-else-if="error" class="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
      <p>{{ error }}</p>
      <AppButton variant="ghost" size="sm" @click="load">重试</AppButton>
    </div>
    <div v-else class="flex flex-col items-center gap-2 py-8 text-center text-xs text-muted-foreground">
      <FileText class="size-5 opacity-60" />
      <p>{{ kind === 'README' ? '该版本暂无使用文档' : '该版本暂无更新日志' }}</p>
    </div>
  </div>
</template>
