<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, Trash2 } from 'lucide-vue-next'

import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import { api } from '@/lib/api'
import { toast, toastFromError } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'
import { useSecurityStore } from '@/stores/security'

const router = useRouter()
const auth = useAuthStore()
const security = useSecurityStore()

const open = ref(false)
const busy = ref(false)
const confirmation = ref('')

const username = computed(() => auth.user?.username || '')
const canDelete = computed(() => !!username.value && confirmation.value === username.value)

function reset() {
  confirmation.value = ''
}

async function remove() {
  if (!canDelete.value) return
  busy.value = true
  try {
    const proof = await security.requestProof({
      scope: 'account.delete',
      title: '验证删除账号',
      description: '删除账号是不可逆操作，请完成身份验证后继续。',
    })
    if (!proof) return
    await api.delete('/api/user/self', undefined, { headers: security.proofHeaders(proof) })
    toast.success('账号已删除')
    open.value = false
    reset()
    auth.clear()
    await router.replace('/sign-in')
  } catch (error) {
    toastFromError(error, '删除账号失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-start gap-3">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
        <Trash2 class="size-5" />
      </div>
      <div>
        <p class="text-sm font-semibold">删除账号</p>
        <p class="mt-1 text-xs text-muted-foreground">永久删除账号及全部数据，操作不可撤销</p>
      </div>
    </div>
    <AppButton size="sm" variant="destructive" @click="open = true">删除账号</AppButton>

    <AppDialog
      v-model="open"
      title="删除账号"
      description="此操作不可逆，将永久删除你的账号和全部数据。"
      size="sm"
      @update:model-value="(value) => !value && reset()"
    >
      <div class="space-y-4">
        <div class="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
          <AlertTriangle class="mt-0.5 size-4 shrink-0" />
          <span>警告：此操作是永久性的，删除后无法恢复。</span>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">
            请输入用户名 <strong class="text-foreground">{{ username }}</strong> 以确认删除
          </label>
          <AppInput v-model="confirmation" autocomplete="off" :placeholder="username" />
        </div>
      </div>
      <template #footer>
        <AppButton variant="outline" @click="open = false">取消</AppButton>
        <AppButton variant="destructive" :loading="busy" :disabled="!canDelete" @click="remove">确认删除</AppButton>
      </template>
    </AppDialog>
  </div>
</template>
