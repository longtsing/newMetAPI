<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppBadge from '@/components/ui/AppBadge.vue'
import AppTabs from '@/components/ui/AppTabs.vue'
import { useAuthStore } from '@/stores/auth'
import ModelPricesPanel from './ModelPricesPanel.vue'
import ToolPricesPanel from './ToolPricesPanel.vue'
import UpstreamSyncPanel from './UpstreamSyncPanel.vue'

const emit = defineEmits<{ (event: 'dirty-change', value: boolean): void }>()

const auth = useAuthStore()
const editable = computed(() => auth.isAdmin || auth.isRoot)

const activeTab = ref('models')
const tabItems = [
  { key: 'models', label: '模型价格' },
  { key: 'unset-models', label: '未设置价格模型' },
  { key: 'tool-prices', label: '工具价格' },
  { key: 'upstream-sync', label: '上游价格同步' },
]

const pricingDirty = ref(false)
const toolDirty = ref(false)
const dirty = computed(() => pricingDirty.value || toolDirty.value)

function onPricesDirty(value: boolean) {
  pricingDirty.value = value
}
function onToolDirty(value: boolean) {
  toolDirty.value = value
}

watch(dirty, (value) => emit('dirty-change', value))
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppTabs v-model="activeTab" :items="tabItems" />
      <AppBadge v-if="!editable" variant="secondary">只读模式</AppBadge>
    </div>

    <section class="card-surface p-5">
      <!-- 保持三个面板常驻，切换页签不会丢失未保存的草稿 -->
      <ModelPricesPanel
        v-show="activeTab === 'models' || activeTab === 'unset-models'"
        :variant="activeTab === 'unset-models' ? 'unset' : 'models'"
        :editable="editable"
        @dirty-change="onPricesDirty"
      />
      <ToolPricesPanel
        v-show="activeTab === 'tool-prices'"
        :editable="editable"
        @dirty-change="onToolDirty"
      />
      <UpstreamSyncPanel v-show="activeTab === 'upstream-sync'" :editable="editable" />
    </section>
  </div>
</template>
