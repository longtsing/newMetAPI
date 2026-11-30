<script setup lang="ts">
import { ShieldAlert } from 'lucide-vue-next'
</script>

<template>
  <div class="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
    <div class="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
      <ShieldAlert class="size-7" />
    </div>
    <p class="mt-6 text-2xl font-semibold tracking-tight">没有访问权限</p>
    <p class="mt-2 text-sm text-muted-foreground">
      当前账号不是管理员，无法访问该页面。如需权限请联系系统管理员。
    </p>
    <router-link to="/dashboard" class="mt-6 text-sm text-primary hover:underline">返回概览</router-link>
  </div>
</template>
