<script setup lang="ts">
import { computed } from 'vue'

import { isHttpUrl, looksLikeHtml, renderMarkdown } from '@/lib/rich-content'

const props = defineProps({
  content: { type: String, required: true },
  /** 自定义主页 URL 使用整屏高度；关于页保持常规高度。 */
  fullscreen: { type: Boolean, default: false },
})

const isUrl = computed(() => isHttpUrl(props.content.trim()))
const isHtml = computed(() => !isUrl.value && looksLikeHtml(props.content))
const markdown = computed(() => renderMarkdown(props.content))
</script>

<template>
  <iframe
    v-if="isUrl"
    :src="content.trim()"
    title="自定义内容"
    class="w-full border-0"
    :class="fullscreen ? 'h-[calc(100vh-3.5rem)]' : 'h-[70vh]'"
    sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts allow-top-navigation-by-user-activation"
  />
  <div v-else-if="isHtml" class="rich-content" v-html="content" />
  <div v-else class="rich-content" v-html="markdown" />
</template>
