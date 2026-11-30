<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  getMultiKeyStatus,
  setMultiKeyAction,
  setAllMultiKeys,
} from '../channelApi'
import {
  canEditSensitive,
  channelInfo,
  type KeyStatus,
  type MultiKeyStatusData,
} from '../channelTypes'
import type { ChannelItem } from '@/types/channel'
import AppButton from '@/components/ui/AppButton.vue'
import AppBadge from '@/components/ui/AppBadge.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useAuthStore } from '@/stores/auth'
import { toast, toastFromError } from '@/lib/toast'

const props = defineProps<{
  modelValue: boolean
  channel: ChannelItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'changed'): void
}>()

const auth = useAuthStore()
const canEdit = computed(() => canEditSensitive(auth.user))
const mode = computed(() => (props.channel ? channelInfo(props.channel).multi_key_mode || 'random' : 'random'))

const loading = ref(false)
const acting = ref(false)
const keys = ref<KeyStatus[]>([])
const statusFilter = ref('')
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const totalPages = ref(0)
const enabledCount = ref(0)
const manualDisabledCount = ref(0)
const autoDisabledCount = ref(0)

const filterOptions = [
  { label: '全部状态', value: '' },
  { label: '已启用', value: '1' },
  { label: '手动禁用', value: '2' },
  { label: '自动禁用', value: '3' },
]

function statusLabel(status: number): string {
  return status === 1 ? '启用' : status === 2 ? '手动禁用' : '自动禁用'
}

function statusVariant(status: number): 'success' | 'warning' | 'danger' {
  return status === 1 ? 'success' : status === 2 ? 'warning' : 'danger'
}

watch(
  () => [props.modelValue, props.channel?.id] as const,
  ([open]) => {
    if (!open || !props.channel) return
    page.value = 1
    statusFilter.value = ''
    void load()
  }
)

function close() {
  emit('update:modelValue', false)
}

function applyData(data: MultiKeyStatusData | undefined) {
  keys.value = data?.keys ?? []
  total.value = data?.total ?? 0
  totalPages.value = data?.total_pages ?? 0
  page.value = data?.page ?? 1
  enabledCount.value = data?.enabled_count ?? 0
  manualDisabledCount.value = data?.manual_disabled_count ?? 0
  autoDisabledCount.value = data?.auto_disabled_count ?? 0
}

async function load() {
  if (!props.channel) return
  loading.value = true
  try {
    const res = await getMultiKeyStatus(
      props.channel.id,
      page.value,
      pageSize.value,
      statusFilter.value ? Number(statusFilter.value) : undefined
    )
    applyData(res.data)
  } catch (error) {
    toastFromError(error, '加载密钥状态失败')
  } finally {
    loading.value = false
  }
}

function changeFilter(value: string | number) {
  statusFilter.value = String(value)
  page.value = 1
  void load()
}

function changePage(next: number) {
  page.value = next
  void load()
}

async function act(action: 'enable' | 'disable' | 'delete', index?: number) {
  if (!props.channel || !canEdit.value) return
  acting.value = true
  try {
    if (index !== undefined) {
      const map = { enable: 'enable_key', disable: 'disable_key', delete: 'delete_key' } as const
      await setMultiKeyAction(props.channel.id, map[action], index)
    } else {
      const map = {
        enable: 'enable_all_keys',
        disable: 'disable_all_keys',
        delete: 'delete_disabled_keys',
      } as const
      await setAllMultiKeys(props.channel.id, map[action])
    }
    toast.success('操作成功')
    await load()
    emit('changed')
  } catch (error) {
    toastFromError(error, '操作失败')
  } finally {
    acting.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    :title="`多密钥管理 · ${channel?.name || ''}`"
    :description="`共 ${total} 个密钥，当前轮询模式：${mode === 'polling' ? '顺序轮询' : '随机'}`"
    size="lg"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-3">
      <div class="grid grid-cols-3 gap-2">
        <div class="rounded-lg border border-border p-2 text-center">
          <p class="text-lg font-semibold text-success">{{ enabledCount }}</p>
          <p class="text-[11px] text-muted-foreground">已启用</p>
        </div>
        <div class="rounded-lg border border-border p-2 text-center">
          <p class="text-lg font-semibold text-warning">{{ manualDisabledCount }}</p>
          <p class="text-[11px] text-muted-foreground">手动禁用</p>
        </div>
        <div class="rounded-lg border border-border p-2 text-center">
          <p class="text-lg font-semibold text-destructive">{{ autoDisabledCount }}</p>
          <p class="text-[11px] text-muted-foreground">自动禁用</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <AppSelect :model-value="statusFilter" :options="filterOptions" size="sm" class="w-32" @update:model-value="changeFilter" />
        <AppButton size="sm" variant="outline" :loading="loading" @click="load">刷新</AppButton>
        <div class="ml-auto flex gap-1">
          <AppButton v-if="manualDisabledCount + autoDisabledCount > 0" size="sm" variant="outline" :disabled="!canEdit || acting" @click="act('enable')">全部启用</AppButton>
          <AppButton v-if="enabledCount > 0" size="sm" variant="outline" :disabled="!canEdit || acting" @click="act('disable')">全部禁用</AppButton>
          <AppButton v-if="autoDisabledCount > 0" size="sm" variant="destructive" :disabled="!canEdit || acting" @click="act('delete')">删除自动禁用</AppButton>
        </div>
      </div>
      <p v-if="!canEdit" class="text-[11px] text-muted-foreground">当前账号无敏感操作权限，仅可查看。</p>

      <div class="overflow-hidden rounded-lg border border-border">
        <table class="w-full text-xs">
          <thead class="bg-muted/40 text-muted-foreground">
            <tr>
              <th class="px-3 py-2 text-left font-medium">#</th>
              <th class="px-3 py-2 text-left font-medium">状态</th>
              <th class="px-3 py-2 text-left font-medium">禁用原因</th>
              <th class="px-3 py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="key in keys" :key="key.index" class="border-t border-border">
              <td class="px-3 py-2 font-mono">#{{ key.index + 1 }}</td>
              <td class="px-3 py-2"><AppBadge :variant="statusVariant(key.status)">{{ statusLabel(key.status) }}</AppBadge></td>
              <td class="max-w-[200px] truncate px-3 py-2 text-muted-foreground">{{ key.reason || '-' }}</td>
              <td class="px-3 py-2">
                <div class="flex justify-end gap-1">
                  <AppButton v-if="key.status !== 1" size="sm" variant="ghost" :disabled="!canEdit || acting" @click="act('enable', key.index)">启用</AppButton>
                  <AppButton v-if="key.status === 1" size="sm" variant="ghost" :disabled="!canEdit || acting" @click="act('disable', key.index)">禁用</AppButton>
                  <AppButton size="sm" variant="ghost" class="text-destructive" :disabled="!canEdit || acting" @click="act('delete', key.index)">删除</AppButton>
                </div>
              </td>
            </tr>
            <tr v-if="!keys.length && !loading">
              <td colspan="4" class="py-8 text-center text-muted-foreground">暂无密钥</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="totalPages > 1" class="flex items-center justify-between text-xs text-muted-foreground">
        <span>第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 个</span>
        <div class="flex gap-1">
          <AppButton size="sm" variant="outline" :disabled="page <= 1 || loading" @click="changePage(page - 1)">上一页</AppButton>
          <AppButton size="sm" variant="outline" :disabled="page >= totalPages || loading" @click="changePage(page + 1)">下一页</AppButton>
        </div>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="close">关闭</AppButton>
    </template>
  </AppDialog>
</template>
