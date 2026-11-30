<script setup lang="ts">
import { ref } from 'vue'
import { Mail } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import { api } from '@/lib/api'
import { toast } from '@/lib/toast'

const email = ref('')
const submitting = ref(false)
const sent = ref(false)
const errorText = ref('')

async function submit() {
  errorText.value = ''
  if (!email.value.trim()) {
    errorText.value = '请输入注册邮箱'
    return
  }
  submitting.value = true
  try {
    await api.get('/api/reset_password', { email: email.value.trim() })
    sent.value = true
    toast.success('重置邮件已发送，请查收')
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '发送失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <div class="space-y-6">
      <div class="space-y-1.5">
        <h1 class="text-2xl font-semibold tracking-tight">找回密码</h1>
        <p class="text-sm text-muted-foreground">输入注册邮箱，我们会发送一封重置密码的邮件。</p>
      </div>

      <div v-if="sent" class="rounded-xl border border-border bg-muted/40 px-4 py-5 text-sm">
        <p class="font-medium">邮件已发送</p>
        <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
          请前往 {{ email }} 查收邮件，并按邮件中的链接重置密码。若未收到，请检查垃圾邮件箱。
        </p>
        <router-link to="/sign-in" class="mt-3 inline-block text-xs text-primary hover:underline">
          返回登录
        </router-link>
      </div>

      <form v-else class="space-y-4" @submit.prevent="submit">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground">注册邮箱</label>
          <AppInput v-model="email" size="lg" type="email" placeholder="name@example.com" autocomplete="email" />
        </div>

        <p v-if="errorText" class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {{ errorText }}
        </p>

        <AppButton type="submit" size="lg" block :loading="submitting">
          <Mail v-if="!submitting" class="size-4" />
          发送重置邮件
        </AppButton>
      </form>

      <div class="text-center text-xs text-muted-foreground">
        <router-link to="/sign-in" class="hover:text-foreground">返回登录</router-link>
      </div>
    </div>
  </AuthLayout>
</template>
