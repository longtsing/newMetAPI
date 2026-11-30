<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { LayoutGrid, MessageSquare, Moon, Search, Sun, Ticket, Users } from 'lucide-vue-next'

import { NAV_GROUPS } from '@/config/navigation'
import { cn } from '@/lib/utils'
import { useUiStore } from '@/stores/ui'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emits = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const router = useRouter()
const ui = useUiStore()
const query = ref('')

interface CommandEntry {
  title: string
  group: string
  url?: string
  icon: unknown
  action?: () => void
}

const entries = computed<CommandEntry[]>(() => {
  const nav: CommandEntry[] = NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      title: item.title,
      group: group.title,
      url: item.url,
      icon: item.icon,
    }))
  )
  const extras: CommandEntry[] = [
    { title: '模型价格', group: '公开页面', url: '/pricing', icon: Ticket },
    { title: '关于我们', group: '公开页面', url: '/about', icon: Users },
    { title: '首页', group: '公开页面', url: '/', icon: LayoutGrid },
    { title: '浅色模式', group: '外观', icon: Sun, action: () => ui.setTheme('light') },
    { title: '深色模式', group: '外观', icon: Moon, action: () => ui.setTheme('dark') },
  ]
  return [...nav, ...extras]
})

const results = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return entries.value
  return entries.value.filter(
    (item) => item.title.toLowerCase().includes(keyword) || item.group.includes(keyword)
  )
})

function close() {
  emits('update:modelValue', false)
  query.value = ''
}

function run(item: CommandEntry) {
  if (item.action) {
    item.action()
    close()
    return
  }
  if (!item.url) return
  router.push(item.url)
  close()
}

function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    emits('update:modelValue', true)
  }
  if (event.key === 'Escape') close()
}

watch(
  () => props.modelValue,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
  },
  { immediate: true }
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh] backdrop-blur-[2px]"
        @click.self="close"
      >
        <div class="card-surface w-full max-w-lg overflow-hidden shadow-2xl">
          <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
            <Search class="size-4 text-muted-foreground" />
            <input
              v-model="query"
              autofocus
              placeholder="搜索页面、功能…"
              class="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd class="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">ESC</kbd>
          </div>
          <div class="max-h-80 overflow-y-auto p-1.5">
            <button
              v-for="(item, index) in results"
              :key="item.url || `${item.group}-${index}`"
              :class="
                cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                  'hover:bg-accent hover:text-accent-foreground'
                )
              "
              @click="run(item)"
            >
              <component :is="item.icon" class="size-4 text-muted-foreground" />
              <span class="flex-1 truncate">{{ item.title }}</span>
              <span class="text-[11px] text-muted-foreground">{{ item.group }}</span>
            </button>
            <div v-if="!results.length" class="px-3 py-8 text-center text-sm text-muted-foreground">
              没有匹配的页面
            </div>
          </div>
          <div class="flex items-center gap-3 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            <span class="inline-flex items-center gap-1"><MessageSquare class="size-3" /> 快捷导航</span>
            <span class="ml-auto">Ctrl / ⌘ + K 随时唤起</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
