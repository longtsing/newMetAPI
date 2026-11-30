<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { UserPlus } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import { BRAND } from '@/lib/brand'
import { toast } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

const username = ref('')
const password = ref('')
const email = ref('')
const affCode = ref('')
const submitting = ref(false)
const errorText = ref('')

async function submit() {
  errorText.value = ''
  if (!username.value.trim() || !password.value) {
    errorText.value = '用户名与密码不能为空'
    return
  }
  if (username.value.trim().length < 3) {
    errorText.value = '用户名至少 3 个字符'
    return
  }
  submitting.value = true
  try {
    const res = await auth.register({
      username: username.value.trim(),
      password: password.value,
      email: email.value.trim() || undefined,
      aff_code: affCode.value.trim() || undefined,
    })
    toast.success(res.message || '注册成功，请登录')
    router.push('/sign-in')
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '注册失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <div class="space-y-6">
      <div class="space-y-1.5">
        <h1 class="text-2xl font-semibold tracking-tight">创建{{ BRAND.name }}账号</h1>
        <p class="text-sm text-muted-foreground">
          已有账号？
          <router-link to="/sign-in" class="font-medium text-primary underline-offset-4 hover:underline">
            直接登录
          </router-link>
        </p>
      </div>

      <form class="space-y-4" @submit.prevent="submit">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">用户名</label>
          <AppInput v-model="username" size="lg" placeholder="用于登录的用户名" autocomplete="username" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">密码</label>
          <AppInput v-model="password" size="lg" type="password" placeholder="设置登录密码" autocomplete="new-password" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">邮箱（可选）</label>
          <AppInput v-model="email" size="lg" type="email" placeholder="用于找回密码与通知" autocomplete="email" />
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">邀请码（可选）</label>
          <AppInput v-model="affCode" size="lg" placeholder="填写邀请码可获得额外额度" />
        </div>

        <p v-if="errorText" class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {{ errorText }}
        </p>

        <AppButton type="submit" size="lg" block :loading="submitting">
          <UserPlus v-if="!submitting" class="size-4" />
          注册账号
        </AppButton>
      </form>

      <p class="text-center text-[11px] leading-relaxed text-muted-foreground">
        注册即表示你同意 {{ BRAND.teamFullName }}的服务条款与隐私政策。
      </p>
    </div>
  </AuthLayout>
</template>
