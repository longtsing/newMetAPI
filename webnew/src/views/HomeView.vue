<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ArrowRight,
  Blocks,
  CircleDollarSign,
  Gauge,
  Layers,
  Lock,
  Radar,
  Rocket,
  Sparkles,
  Terminal,
} from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
import AppSpinner from '@/components/ui/AppSpinner.vue'
import RichContent from '@/components/ui/RichContent.vue'
import { api } from '@/lib/api'
import { BRAND } from '@/lib/brand'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

const auth = useAuthStore()
const system = useSystemStore()
const customContent = ref('')
const loadingCustom = ref(true)

onMounted(async () => {
  void system.load()
  try {
    const res = await api.get<{ success?: boolean; data?: string }>(
      '/api/home_page_content',
      undefined,
      { skipAuthHandler: true }
    )
    if (typeof res.data === 'string' && res.data.trim()) {
      customContent.value = res.data.trim()
    }
  } catch {
    // 后端未配置自定义主页时展示默认内容。
  } finally {
    loadingCustom.value = false
  }
})

const providers = ['通义千问', 'DeepSeek', '豆包', 'OpenAI', 'Claude', 'Gemini', 'Kimi', '智谱 GLM']

const stats = [
  { value: '50+', label: '上游服务接入' },
  { value: '100+', label: '模型计费支持' },
  { value: '4', label: '兼容 API 协议' },
  { value: '99.9%', label: '网关可用性' },
]

const features = [
  { icon: Rocket, title: '毫秒级转发', desc: '多线路智能调度与连接复用，长尾模型也能保持低延迟首字响应。' },
  { icon: Lock, title: '统一鉴权', desc: '一套密钥打通全部模型，细粒度额度、分组与过期策略集中管理。' },
  { icon: CircleDollarSign, title: '成本可控', desc: '按模型、按用户、按分组多维计费，实时额度预警与账单明细。' },
  { icon: Layers, title: '多协议兼容', desc: '兼容 OpenAI、Anthropic、Gemini 等主流接口形态，迁移零改造。' },
  { icon: Radar, title: '全链路可观测', desc: '请求日志、渠道健康度、模型用量分布与性能指标一屏掌握。' },
  { icon: Blocks, title: '高可用架构', desc: '渠道权重、优先级与自动重试，故障上游自动摘除并回切。' },
]

const steps = [
  { step: '01', title: '创建 API 密钥', desc: '在控制台创建密钥，设置额度、可用模型与过期时间。' },
  { step: '02', title: '选择模型', desc: '从统一模型目录中挑选合适的模型，或按分组自动路由。' },
  { step: '03', title: '发起调用', desc: '使用标准 OpenAI 兼容协议调用，无需为每个上游单独适配。' },
]

const primaryHref = computed(() => (auth.isSignedIn ? '/dashboard' : '/sign-up'))
const publicOrigin = computed(() => {
  const status = system.status as unknown as Record<string, unknown> | null
  const configured = status?.server_address ?? status?.serverAddress
  if (typeof configured === 'string' && configured.trim()) return configured.trim()
  return typeof window !== 'undefined' ? window.location.origin : ''
})

const snippet = computed(
  () => `curl ${publicOrigin.value}/v1/chat/completions \\
  -H "Authorization: Bearer sk-your-key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "deepseek-chat",
    "messages": [{"role": "user", "content": "你好，模型集群"}]
  }'`
)
</script>

<template>
  <PublicLayout>
    <div v-if="loadingCustom" class="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-muted-foreground">
      <AppSpinner /> 正在加载首页…
    </div>
    <RichContent v-else-if="customContent" :content="customContent" fullscreen />
    <template v-else>
    <section class="relative overflow-hidden px-4 pt-20 pb-14 sm:px-6 md:pt-28 md:pb-20">
      <div
        class="pointer-events-none absolute inset-0 -z-10 opacity-25 dark:opacity-[0.12]"
        style="background: radial-gradient(ellipse 60% 50% at 18% 18%, oklch(0.72 0.18 250 / 80%) 0%, transparent 70%), radial-gradient(ellipse 50% 40% at 82% 12%, oklch(0.65 0.15 200 / 60%) 0%, transparent 70%), radial-gradient(ellipse 40% 35% at 45% 85%, oklch(0.70 0.12 280 / 35%) 0%, transparent 70%)"
      />
      <div
        class="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] opacity-[0.08] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_30%,black_20%,transparent_100%)]"
      />

      <div class="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-12 lg:gap-10">
        <div class="lg:col-span-6">
          <div class="mb-5 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/5 px-3 py-1.5 text-[11px] font-medium text-primary">
            <span class="relative flex size-1.5">
              <span class="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-70" />
              <span class="relative inline-flex size-1.5 rounded-full bg-primary" />
            </span>
            {{ BRAND.team }} · 模型接入基础设施
          </div>

          <h1 class="text-[clamp(2.15rem,4.5vw,3.3rem)] leading-[1.12] font-bold tracking-tight text-balance">
            统一 API 网关，<br />
            <span class="bg-gradient-to-r from-blue-400 via-violet-400 to-cyan-500 bg-clip-text text-transparent">
              接入多家大模型服务
            </span>
          </h1>

          <p class="mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            用一套标准协议对接多家上游模型服务，把鉴权、计费、限流、路由与观测交给 {{ BRAND.name }}，
            让应用只关心业务本身。
          </p>

          <div class="mt-8 flex flex-wrap items-center gap-3">
            <router-link
              :to="primaryHref"
              class="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
            >
              免费开始使用
              <ArrowRight class="size-4" />
            </router-link>
            <router-link
              to="/pricing"
              class="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border/60 px-5 text-sm font-medium transition-colors hover:bg-muted"
            >
              查看模型价格
            </router-link>
          </div>

          <div class="mt-9">
            <p class="text-[11px] tracking-wide text-muted-foreground uppercase">已支持的上游模型</p>
            <div class="mt-3 flex flex-wrap gap-2">
              <span
                v-for="provider in providers"
                :key="provider"
                class="rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground"
              >
                {{ provider }}
              </span>
            </div>
          </div>
        </div>

        <div class="lg:col-span-6">
          <div class="card-surface overflow-hidden p-0 shadow-xl">
            <div class="flex items-center gap-2 border-b border-border px-4 py-2.5">
              <span class="size-2.5 rounded-full bg-destructive/70" />
              <span class="size-2.5 rounded-full bg-warning/70" />
              <span class="size-2.5 rounded-full bg-success/70" />
              <span class="ml-2 text-[11px] text-muted-foreground">terminal</span>
              <span class="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Terminal class="size-3" /> {{ BRAND.name }}
              </span>
            </div>
            <pre class="overflow-x-auto px-4 py-4 font-mono text-[11.5px] leading-relaxed text-muted-foreground sm:text-xs"><code>{{ snippet }}</code></pre>
            <div class="flex items-center justify-between border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
              <span class="inline-flex items-center gap-1"><Sparkles class="size-3" /> OpenAI 兼容协议</span>
              <span>SSE 流式输出 · 自动重试</span>
            </div>
          </div>

          <div class="mt-4 grid grid-cols-2 gap-3">
            <div class="card-surface p-4">
              <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Gauge class="size-3.5" /> 平均首字延迟
              </p>
              <p class="mt-2 text-2xl font-semibold tabular-nums">~180<span class="ml-0.5 text-sm font-normal">ms</span></p>
            </div>
            <div class="card-surface p-4">
              <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Radar class="size-3.5" /> 渠道健康度
              </p>
              <p class="mt-2 text-2xl font-semibold tabular-nums">99.9<span class="ml-0.5 text-sm font-normal">%</span></p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="border-y border-border/60 bg-muted/30 py-10">
      <div class="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 sm:px-6 md:grid-cols-4">
        <div v-for="item in stats" :key="item.label" class="text-center md:text-left">
          <p class="text-3xl font-semibold tracking-tight">{{ item.value }}</p>
          <p class="mt-1 text-xs text-muted-foreground">{{ item.label }}</p>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <div class="max-w-2xl">
        <h2 class="text-2xl font-semibold tracking-tight md:text-3xl">把多家模型的接入，统一到一个端点</h2>
        <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
          从密钥签发到用量结算，{{ BRAND.name }} 覆盖模型网关的全部环节，团队不必为每个上游重复适配。
        </p>
      </div>
      <div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="item in features" :key="item.title" class="card-surface p-5 transition-shadow hover:shadow-md">
          <div class="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <component :is="item.icon" class="size-5" />
          </div>
          <p class="mt-4 text-sm font-semibold">{{ item.title }}</p>
          <p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">{{ item.desc }}</p>
        </div>
      </div>
    </section>

    <section class="border-t border-border/60 bg-muted/20 py-16 md:py-20">
      <div class="mx-auto max-w-6xl px-4 sm:px-6">
        <div class="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <h2 class="text-2xl font-semibold tracking-tight">三步完成接入</h2>
          <p class="text-xs text-muted-foreground">无需改造现有应用，替换 Base URL 即可迁移</p>
        </div>
        <div class="mt-10 grid gap-5 md:grid-cols-3">
          <div v-for="item in steps" :key="item.step" class="relative rounded-2xl border border-border/70 bg-background p-6">
            <span class="text-3xl font-semibold text-primary/25">{{ item.step }}</span>
            <p class="mt-3 text-sm font-semibold">{{ item.title }}</p>
            <p class="mt-2 text-xs leading-relaxed text-muted-foreground">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="px-4 py-16 sm:px-6 md:py-24">
      <div class="relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-border bg-card p-8 text-center md:p-12">
        <div class="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-cyan-400/10" />
        <h2 class="relative text-2xl font-semibold tracking-tight md:text-3xl">现在就把模型接入，交给 {{ BRAND.name }}</h2>
        <p class="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
          注册即获赠体验额度，创建第一把密钥只需一分钟。
        </p>
        <div class="relative mt-7 flex flex-wrap justify-center gap-3">
          <router-link
            :to="primaryHref"
            class="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            创建账号
            <ArrowRight class="size-4" />
          </router-link>
          <router-link
            to="/sign-in"
            class="inline-flex h-11 items-center rounded-lg border border-border px-6 text-sm font-medium transition-colors hover:bg-muted"
          >
            已有账号，直接登录
          </router-link>
        </div>
      </div>
    </section>
    </template>
  </PublicLayout>
</template>
