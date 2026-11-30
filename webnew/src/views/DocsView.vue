<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { ArrowRight, BookOpen, ExternalLink, FileText, KeyRound } from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
import guideSource from '@/docs/guide.md?raw'
import { escapeHtml, renderMarkdown } from '@/lib/markdown'
import { externalDocsUrl } from '@/lib/top-nav'
import { useSystemStore } from '@/stores/system'

const system = useSystemStore()

onMounted(() => {
  void system.load()
})

const origin = computed(() => {
  const configured = system.status?.server_address
  return typeof configured === 'string' && configured.trim()
    ? configured.trim().replace(/\/$/, '')
    : window.location.origin
})

const docsLink = computed(() => externalDocsUrl(system.status))

const html = computed(() => {
  const source = guideSource
    .replaceAll('{{BASE_URL}}', escapeHtml(origin.value))
    .replaceAll('{{MODEL}}', 'MiniMax-M3.1-Flash')
  return renderMarkdown(source)
})

const highlights = [
  { icon: KeyRound, title: '一把密钥', desc: '按模型、分组和额度控制调用权限。' },
  { icon: FileText, title: 'OpenAI 兼容', desc: '标准协议与 SDK 开箱即用。' },
  { icon: BookOpen, title: 'Markdown 文档', desc: '文档源文件随前端仓库维护，随构建一起发布。' },
]
</script>

<template>
  <PublicLayout>
    <section class="mx-auto max-w-5xl px-4 pt-14 pb-10 sm:px-6">
      <p class="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] text-muted-foreground">
        <BookOpen class="size-3.5 text-primary" /> 开发者文档
      </p>
      <h1 class="mt-5 text-3xl font-semibold tracking-tight md:text-4xl">从一把密钥开始，接入全部模型</h1>
      <p class="mt-4 text-sm leading-relaxed text-muted-foreground">
        本站地址：<code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{{ origin }}</code>
      </p>

      <div class="mt-6 flex flex-wrap gap-3">
        <router-link
          to="/keys"
          class="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          创建 API 密钥 <ArrowRight class="size-4" />
        </router-link>
        <a
          v-if="docsLink"
          :href="docsLink"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-4 text-sm transition-colors hover:bg-muted"
        >
          外部文档 <ExternalLink class="size-3.5" />
        </a>
        <router-link
          to="/pricing"
          class="inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm transition-colors hover:bg-muted"
        >
          查看模型广场
        </router-link>
      </div>

      <div class="mt-8 grid gap-3 sm:grid-cols-3">
        <div v-for="item in highlights" :key="item.title" class="card-surface flex gap-3 p-4">
          <component :is="item.icon" class="mt-0.5 size-4 shrink-0 text-primary" />
          <div>
            <p class="text-sm font-medium">{{ item.title }}</p>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="border-t border-border/60 bg-muted/20 py-12">
      <div class="mx-auto max-w-5xl px-4 sm:px-6">
        <article class="markdown-body card-surface p-6 sm:p-9" v-html="html" />
      </div>
    </section>
  </PublicLayout>
</template>
