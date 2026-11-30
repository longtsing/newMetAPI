<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Cpu, Globe2, HeartHandshake, Layers3, ShieldCheck, Sparkles } from 'lucide-vue-next'

import PublicLayout from '@/components/layout/PublicLayout.vue'
import AppSpinner from '@/components/ui/AppSpinner.vue'
import RichContent from '@/components/ui/RichContent.vue'
import { api } from '@/lib/api'
import { BRAND } from '@/lib/brand'

const customContent = ref('')
const loadingCustom = ref(true)

onMounted(async () => {
  try {
    const res = await api.get<{ success?: boolean; data?: string }>('/api/about', undefined, {
      skipAuthHandler: true,
    })
    if (typeof res.data === 'string' && res.data.trim()) {
      customContent.value = res.data.trim()
    }
  } catch {
    // 后端未配置关于内容时展示默认内容。
  } finally {
    loadingCustom.value = false
  }
})

const values = [
  { icon: Layers3, title: '统一入口', desc: '多个上游渠道、多套协议、多种计费方式，收进一份模型目录和一个调用端点。' },
  { icon: ShieldCheck, title: '集中管理', desc: '密钥、额度、分组、模型权限与审计记录放在同一处，运营情况可以随时查。' },
  { icon: Cpu, title: '稳定调用', desc: '连接复用、按权重分流与失败重试，尽量减少单条渠道故障对业务的影响。' },
]

const milestones = [
  { year: '2024', title: '方案起步', desc: '在气象业务系统对接模型服务的场景中，整理出统一接入的初步方案。' },
  { year: '2025', title: '网关建成', desc: '完成渠道调度、计费与调用日志，支撑多个内部业务系统上线运行。' },
  { year: '2026', title: '平台成型', desc: `${BRAND.name} 对外开放，具备完整的控制台、计费与运营管理功能。` },
]
</script>

<template>
  <PublicLayout>
    <div v-if="loadingCustom" class="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-muted-foreground">
      <AppSpinner /> 正在加载关于内容…
    </div>
    <div v-else-if="customContent" class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <RichContent :content="customContent" />
    </div>
    <template v-else>
    <section class="mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6">
      <div class="max-w-3xl">
        <p class="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] text-muted-foreground">
          <Sparkles class="size-3.5 text-primary" /> 关于 {{ BRAND.team }}
        </p>
        <h1 class="mt-5 text-3xl font-semibold tracking-tight md:text-4xl">
          把模型接入做成一项<span class="text-primary">长期可运维</span>的工作
        </h1>
        <p class="mt-4 text-sm leading-relaxed text-muted-foreground">
          {{ BRAND.teamFullName }}研制完成本平台，最初用于气象业务系统对接多家大模型服务。
          接入的模型和渠道变多以后，鉴权、计费、路由、限流和观测都需要统一管理，平台因此逐步成形：
          对外只保留一个地址和一套密钥，内部则把每一项配置和每一次调用都记录下来。
        </p>
      </div>

      <div class="mt-12 grid gap-4 md:grid-cols-3">
        <div v-for="item in values" :key="item.title" class="card-surface p-6">
          <div class="flex size-11 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <component :is="item.icon" class="size-5" />
          </div>
          <p class="mt-4 text-sm font-semibold">{{ item.title }}</p>
          <p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">{{ item.desc }}</p>
        </div>
      </div>
    </section>

    <section class="border-y border-border/60 bg-muted/25 py-14">
      <div class="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 class="text-xl font-semibold tracking-tight">发展历程</h2>
        <div class="mt-8 grid gap-4 md:grid-cols-3">
          <div v-for="item in milestones" :key="item.year" class="rounded-2xl border border-border/70 bg-background p-5">
            <p class="font-mono text-xs text-primary">{{ item.year }}</p>
            <p class="mt-2 text-sm font-semibold">{{ item.title }}</p>
            <p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div class="grid gap-6 md:grid-cols-2">
        <div class="card-surface p-6">
          <p class="flex items-center gap-2 text-sm font-semibold"><Globe2 class="size-4 text-primary" /> 适用范围</p>
          <p class="mt-3 text-xs leading-relaxed text-muted-foreground">
            {{ BRAND.name }} 面向内部业务系统和合作单位提供模型调用服务，可私有化部署在自有服务器上，
            账号、密钥与调用数据都保存在本单位自己的存储中。
          </p>
        </div>
        <div class="card-surface p-6">
          <p class="flex items-center gap-2 text-sm font-semibold"><HeartHandshake class="size-4 text-primary" /> 联系方式</p>
          <p class="mt-3 text-xs leading-relaxed text-muted-foreground">
            使用中遇到问题，可联系平台运维人员，或在控制台的“反馈”入口提交工单。
          </p>
        </div>
      </div>
    </section>
    </template>
  </PublicLayout>
</template>
