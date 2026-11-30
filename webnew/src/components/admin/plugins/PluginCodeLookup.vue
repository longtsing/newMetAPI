<script setup lang="ts">
import { ref } from 'vue'
import { Search } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { findPluginByCode, type MarketplacePlugin, type MarketplaceSource } from './marketplace'

export type PluginCodeMatch = {
  code: string
  source: MarketplaceSource
  plugin: MarketplacePlugin
}

const props = defineProps<{
  officialSources: MarketplaceSource[]
  communitySource?: MarketplaceSource
}>()

const emit = defineEmits<{ (event: 'result', match: PluginCodeMatch | null): void }>()

const code = ref('')
const loading = ref(false)
const message = ref('')

const PLUGIN_CODE = /^\d{8}$/

async function lookup() {
  const trimmed = code.value.trim()
  if (!PLUGIN_CODE.test(trimmed)) return
  loading.value = true
  message.value = ''
  try {
    const found = await findPluginByCode(trimmed, props.officialSources, props.communitySource, async (url) => {
      const { fetchMarketplaceIndex } = await import('./marketplace')
      return fetchMarketplaceIndex(url)
    })
    emit('result', found ? { code: trimmed, ...found } : null)
    if (!found) message.value = '没有找到该代码的插件。'
  } catch {
    message.value = '查询失败，请稍后重试。'
    emit('result', null)
  } finally {
    loading.value = false
  }
}

function onInput(value: string | number) {
  code.value = String(value)
  message.value = ''
}
</script>

<template>
  <form class="flex flex-wrap items-center gap-2" @submit.prevent="lookup">
    <label class="shrink-0 text-xs font-medium">插件代码</label>
    <AppInput
      :model-value="code"
      placeholder="12345678"
      size="sm"
      class="w-32 font-mono"
      inputmode="numeric"
      autocomplete="off"
      @update:model-value="onInput"
    />
    <AppButton type="submit" size="sm" variant="outline" :disabled="!PLUGIN_CODE.test(code.trim()) || loading" :loading="loading">
      <Search class="size-3.5" /> 查找
    </AppButton>
    <p v-if="message" class="w-full text-[11px] text-destructive">{{ message }}</p>
  </form>
</template>
