<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loader2, LogIn } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import { toast } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'
import { BRAND } from '@/lib/brand'

const auth = useAuthStore()
const system = useSystemStore()
const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const submitting = ref(false)
const errorText = ref('')

const registerPath = computed(() => (system.registerEnabled ? '/sign-up' : ''))

const safeRedirect = computed(() => {
  const target = String(route.query.redirect ?? '')
  if (target.startsWith('/') && !target.startsWith('//')) return target
  return '/dashboard'
})

async function submit() {
  errorText.value = ''
  if (!username.value.trim()) {
    errorText.value = '请输入用户名'
    return
  }
  if (!password.value) {
    errorText.value = '请输入密码'
    return
  }
  submitting.value = true
  try {
    await auth.login({ username: username.value.trim(), password: password.value })
    toast.success(`欢迎回来，${auth.displayName}`)
    router.replace(safeRedirect.value)
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '登录失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <div class="space-y-6">
      <div class="space-y-1.5">
        <h1 class="text-2xl font-semibold tracking-tight">登录{{ BRAND.name }}</h1>
        <p v-if="registerPath" class="text-sm text-muted-foreground">
          还没有账号？
          <router-link :to="registerPath" class="font-medium text-primary underline-offset-4 hover:underline">
            立即注册
          </router-link>
        </p>
      </div>

      <form class="space-y-4" @submit.prevent="submit">
        <div class="space-y-1.5">
          <label for="username" class="text-xs font-medium text-muted-foreground">用户名</label>
          <AppInput id="username" v-model="username" size="lg" placeholder="请输入用户名" autocomplete="username" />
        </div>
        <div class="space-y-1.5">
          <label for="password" class="text-xs font-medium text-muted-foreground">密码</label>
          <AppInput
            id="password"
            v-model="password"
            size="lg"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
            :invalid="!!errorText && !password"
            @keydown.enter="submit"
          />
        </div>

        <p v-if="errorText" class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {{ errorText }}
        </p>

        <AppButton type="submit" size="lg" block :loading="submitting">
          <LogIn v-if="!submitting" class="size-4" />
          登录
        </AppButton>
      </form>

      <div class="flex items-center justify-between text-xs text-muted-foreground">
        <router-link to="/reset" class="hover:text-foreground">忘记密码？</router-link>
        <router-link to="/pricing" class="hover:text-foreground">查看模型价格</router-link>
      </div>

      <p class="text-center text-[11px] leading-relaxed text-muted-foreground">
        登录即表示你同意 {{ BRAND.teamFullName }}的服务条款与隐私政策。
      </p>
    </div>
  </AuthLayout>
</template>
