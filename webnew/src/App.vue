<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'

import SecurityVerifyDialog from '@/components/security/SecurityVerifyDialog.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import { onUnauthorized } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useSystemStore } from '@/stores/system'

const router = useRouter()
const auth = useAuthStore()
const system = useSystemStore()

onUnauthorized(() => {
  if (!auth.isSignedIn) return
  auth.clear()
  const current = router.currentRoute.value
  if (!current.meta.guestOnly && current.path !== '/') {
    router.replace({ path: '/sign-in', query: { redirect: current.fullPath } })
  }
})

onMounted(() => {
  system.load()
})
</script>

<template>
  <router-view />
  <ToastHost />
  <SecurityVerifyDialog />
</template>
