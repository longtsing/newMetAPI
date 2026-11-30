<script setup lang="ts">
import { computed } from 'vue'
import { ShieldCheck } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { useSecurityStore } from '@/stores/security'

const security = useSecurityStore()

const open = computed({
  get: () => security.pending !== null,
  set: (value: boolean) => {
    if (!value) security.cancel()
  },
})

const title = computed(() => security.pending?.operation.title || '安全验证')
const description = computed(
  () =>
    security.pending?.operation.description ||
    '此操作需要重新验证身份，请输入登录密码后继续。'
)

const methods = computed(() => security.pending?.methods ?? [])

</script>

<template>
  <AppDialog v-model="open" :title="title" :description="description" size="sm" elevated>
    <div class="space-y-4">
      <div
        v-if="methods.length > 1"
        class="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-1"
      >
        <button
          v-for="option in methods"
          :key="option.method"
          type="button"
          class="flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors"
          :class="
            security.method === option.method
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="security.method = option.method"
        >
          {{ option.method === 'password' ? '登录密码' : option.method === '2fa' ? '两步验证' : option.method }}
        </button>
      </div>

      <div v-if="security.method === 'password'" class="space-y-1.5">
        <label class="text-xs font-medium text-muted-foreground">登录密码</label>
        <AppInput
          v-model="security.password"
          type="password"
          placeholder="请输入当前账号密码"
          autocomplete="current-password"
          @keydown.enter="security.confirm()"
        />
      </div>

      <div v-else-if="security.method === '2fa'" class="space-y-1.5">
        <label class="text-xs font-medium text-muted-foreground">两步验证码</label>
        <AppInput
          v-model="security.code"
          inputmode="numeric"
          placeholder="请输入 6 位验证码"
          @keydown.enter="security.confirm()"
        />
      </div>

      <div v-else class="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        请使用 {{ security.method }} 完成验证。
      </div>

      <p v-if="security.error" class="text-xs text-destructive">{{ security.error }}</p>

      <div class="flex items-start gap-2 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
        <ShieldCheck class="mt-0.5 size-3.5 shrink-0" />
        <span>验证凭证仅用于本次操作，不会存储到浏览器。</span>
      </div>
    </div>

    <template #footer>
      <AppButton variant="outline" @click="security.cancel()">取消</AppButton>
      <AppButton :loading="security.verifying" @click="security.confirm()">验证并继续</AppButton>
    </template>
  </AppDialog>
</template>
