<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'

interface PrefillGroup {
  id: number
  name: string
  type: 'model' | 'tag' | 'endpoint'
  items: string | string[]
  description?: string
}

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emits('update:modelValue', value),
})

const type = ref<'model' | 'tag' | 'endpoint'>('model')
const rows = ref<PrefillGroup[]>([])
const loading = ref(false)
const saving = ref(false)
const editorOpen = ref(false)
const editingId = ref<number | null>(null)
const form = ref({ name: '', description: '', items: '' })

const typeOptions = [
  { label: '模型预填', value: 'model' },
  { label: '标签预填', value: 'tag' },
  { label: '端点预填', value: 'endpoint' },
]

function itemsText(value: string | string[]): string {
  return Array.isArray(value) ? value.join('\n') : String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean).join('\n')
}

async function load() {
  loading.value = true
  try {
    const res = await api.get<{ success?: boolean; data?: PrefillGroup[] }>('/api/prefill_group', { type: type.value })
    rows.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    toastFromError(error, '加载预填分组失败')
  } finally {
    loading.value = false
  }
}

function resetForm() {
  form.value = { name: '', description: '', items: '' }
  editingId.value = null
}

function openCreate() {
  resetForm()
  editorOpen.value = true
}

function openEdit(row: PrefillGroup) {
  form.value = {
    name: row.name,
    description: row.description ?? '',
    items: itemsText(row.items),
  }
  editingId.value = row.id
  editorOpen.value = true
}

function parseItems(): string[] {
  return form.value.items.split(/[\n,]/).map((item) => item.trim()).filter(Boolean)
}

async function save() {
  if (!form.value.name.trim()) {
    toast.error('请填写分组名称')
    return
  }
  saving.value = true
  try {
    const payload = {
      name: form.value.name.trim(),
      type: type.value,
      description: form.value.description,
      items: parseItems(),
    }
    if (editingId.value !== null) await api.put('/api/prefill_group', { ...payload, id: editingId.value })
    else await api.post('/api/prefill_group', payload)
    toast.success('预填分组已保存')
    editorOpen.value = false
    await load()
  } catch (error) {
    toastFromError(error, '保存预填分组失败')
  } finally {
    saving.value = false
  }
}

async function remove(row: PrefillGroup) {
  try {
    await api.delete(`/api/prefill_group/${row.id}`)
    toast.success('预填分组已删除')
    await load()
  } catch (error) {
    toastFromError(error, '删除预填分组失败')
  }
}

watch(type, load)
onMounted(load)
</script>

<template>
  <AppDialog v-model="open" title="预填分组" size="lg" description="维护模型、标签与端点的快捷预填项。">
    <div class="space-y-4">
      <div class="flex items-center gap-2">
        <select v-model="type" class="w-40 rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option v-for="option in typeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <AppButton size="sm" @click="openCreate"><Plus class="size-3.5" /> 新增分组</AppButton>
      </div>

      <div class="max-h-[46vh] overflow-y-auto rounded-lg border border-border">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="bg-[var(--table-header)] text-xs text-muted-foreground">
              <th class="px-3 py-2 text-left font-medium">名称</th>
              <th class="px-3 py-2 text-left font-medium">内容</th>
              <th class="px-3 py-2 text-left font-medium">说明</th>
              <th class="px-3 py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="4" class="px-3 py-8 text-center text-xs text-muted-foreground">正在加载…</td>
            </tr>
            <tr v-for="row in rows" :key="row.id" class="border-t border-border/70">
              <td class="px-3 py-2 font-medium">{{ row.name }}</td>
              <td class="max-w-xs px-3 py-2 text-xs text-muted-foreground">
                <span class="line-clamp-2">{{ itemsText(row.items).split('\n').join(', ') }}</span>
              </td>
              <td class="px-3 py-2 text-xs text-muted-foreground">{{ row.description || '—' }}</td>
              <td class="px-3 py-2 text-right">
                <AppButton variant="ghost" size="sm" @click="openEdit(row)"><Pencil class="size-3.5" /></AppButton>
                <AppButton variant="ghost" size="sm" @click="remove(row)"><Trash2 class="size-3.5" /></AppButton>
              </td>
            </tr>
            <tr v-if="!loading && !rows.length">
              <td colspan="4" class="px-3 py-10 text-center text-xs text-muted-foreground">暂无预填分组。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <AppDialog v-model="editorOpen" :title="editingId === null ? '新增预填分组' : '编辑预填分组'" size="md">
      <div class="space-y-4">
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">名称</span>
          <input v-model="form.name" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">说明</span>
          <input v-model="form.description" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-medium">内容（每行一项）</span>
          <textarea v-model="form.items" rows="8" class="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs" />
        </label>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="editorOpen = false">取消</AppButton>
        <AppButton :loading="saving" @click="save">保存</AppButton>
      </template>
    </AppDialog>
  </AppDialog>
</template>
