<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Download, Plus, RotateCcw } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import MarketplaceSourceRow from './MarketplaceSourceRow.vue'
import { api, type ApiResponse } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

interface MarketplaceSource {
  name: string
  index_url: string
}

const sources = ref<MarketplaceSource[]>([])
const loading = ref(false)
const saving = ref(false)

async function load() {
  loading.value = true
  try {
    const res = await api.get<ApiResponse<MarketplaceSource[]>>(
      '/api/plugin/task/marketplace/sources'
    )
    sources.value = res.data ?? []
  } catch (error) {
    toastFromError(error, '加载插件市场源失败')
  } finally {
    loading.value = false
  }
}

function add() {
  sources.value.push({ name: '', index_url: '' })
}

function remove(index: number) {
  sources.value.splice(index, 1)
}

function update(index: number, field: 'name' | 'index_url', value: string | number) {
  const item = sources.value[index]
  if (item) item[field] = String(value)
}

async function save() {
  saving.value = true
  try {
    const cleaned = sources.value.filter((item) => item.name.trim() && item.index_url.trim())
    await api.put('/api/plugin/task/marketplace/sources', cleaned)
    toast.success('插件市场源已保存')
    await load()
  } catch (error) {
    toastFromError(error, '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h3 class="text-sm font-semibold">插件市场源</h3>
        <p class="mt-1 text-xs text-muted-foreground">
          配置插件索引地址后，可从社区市场浏览并安装插件。
        </p>
      </div>
      <AppButton size="sm" variant="outline" :loading="loading" @click="load">
        <RotateCcw class="size-3.5" /> 刷新
      </AppButton>
    </div>

    <div class="space-y-3">
      <MarketplaceSourceRow v-for="(source, index) in sources" :key="index" :source="source" @update="(field, value) => update(index, field, value)" @remove="remove(index)" />

      <p v-if="!sources.length" class="py-6 text-center text-xs text-muted-foreground">
        暂无插件市场源
      </p>

      <div class="flex gap-2">
        <AppButton size="sm" variant="outline" @click="add">
          <Plus class="size-3.5" /> 添加源
        </AppButton>
        <AppButton size="sm" :loading="saving" @click="save">
          <Download class="size-3.5" /> 保存
        </AppButton>
      </div>
    </div>
  </div>
</template>
