import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

import AuthenticatedLayout from '@/components/layout/AuthenticatedLayout.vue'
import { toast } from '@/lib/toast'
import { useAuthStore } from '@/stores/auth'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('@/views/HomeView.vue'),
  },
  {
    path: '/pricing',
    component: () => import('@/views/PricingView.vue'),
    meta: { title: '模型广场' },
  },
  {
    path: '/rankings',
    component: () => import('@/views/RankingsView.vue'),
    meta: { title: '排行榜' },
  },
  {
    path: '/docs',
    component: () => import('@/views/DocsView.vue'),
    meta: { title: '文档' },
  },
  {
    path: '/about',
    component: () => import('@/views/AboutView.vue'),
    meta: { title: '关于' },
  },
  {
    path: '/sign-in',
    component: () => import('@/views/auth/SignInView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/sign-up',
    component: () => import('@/views/auth/SignUpView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/reset',
    component: () => import('@/views/auth/ResetPasswordView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/plugin-login/callback/:pluginKey',
    component: () => import('@/components/channels/dialogs/PluginLoginCallback.vue'),
    props: true,
    meta: { title: '插件登录', requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/console',
    component: AuthenticatedLayout,
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/dashboard/overview' },
      { path: '/dashboard', redirect: '/dashboard/overview' },
      { path: '/dashboard/overview', component: () => import('@/views/DashboardOverview.vue'), meta: { title: '概览' } },
      { path: '/dashboard/models', component: () => import('@/views/DashboardModels.vue'), meta: { title: '数据看板' } },
      { path: '/dashboard/flow', component: () => import('@/views/DashboardFlow.vue'), meta: { title: '流量分析' } },
      { path: '/dashboard/users', component: () => import('@/views/DashboardUsers.vue'), meta: { title: '用户分析', requiresAdmin: true } },
      { path: '/playground', component: () => import('@/views/PlaygroundView.vue'), meta: { title: '实验场', immersive: true } },
      { path: '/chat', redirect: '/playground' },
      { path: '/chat/:chatId', component: () => import('@/views/ChatView.vue'), meta: { title: '聊天', immersive: true } },
      { path: '/lab', redirect: '/playground' },
      { path: '/keys', component: () => import('@/views/KeysView.vue'), meta: { title: 'API 密钥' } },
      { path: '/usage-logs', redirect: '/usage-logs/common' },
      { path: '/usage-logs/common', component: () => import('@/views/UsageLogsView.vue'), meta: { title: '使用日志' } },
      { path: '/usage-logs/drawing', component: () => import('@/views/DrawingLogsView.vue'), meta: { title: '绘图日志' } },
      { path: '/audit-logs', component: () => import('@/views/AuditLogsView.vue'), meta: { title: '审计日志' } },
      { path: '/usage-logs/audit', component: () => import('@/views/AuditLogsView.vue'), meta: { title: '审计日志' } },
      { path: '/task-logs', component: () => import('@/views/TaskLogsView.vue'), meta: { title: '任务日志' } },
      { path: '/usage-logs/task', component: () => import('@/views/TaskLogsView.vue'), meta: { title: '任务日志' } },
      { path: '/wallet', component: () => import('@/views/WalletView.vue'), meta: { title: '钱包' } },
      { path: '/profile', component: () => import('@/views/ProfileView.vue'), meta: { title: '个人资料' } },
      { path: '/security', component: () => import('@/views/SecurityView.vue'), meta: { title: '安全与访问' } },
      {
        path: '/channels',
        component: () => import('@/views/admin/ChannelsView.vue'),
        meta: { title: '渠道', requiresAdmin: true },
      },
      {
        path: '/models',
        component: () => import('@/views/admin/ModelsView.vue'),
        meta: { title: '模型', requiresAdmin: true },
      },
      {
        path: '/users',
        component: () => import('@/views/admin/UsersView.vue'),
        meta: { title: '用户', requiresAdmin: true },
      },
      {
        path: '/redemption-codes',
        component: () => import('@/views/admin/RedemptionCodesView.vue'),
        meta: { title: '兑换码', requiresAdmin: true },
      },
      {
        path: '/subscriptions',
        component: () => import('@/views/admin/SubscriptionsView.vue'),
        meta: { title: '订阅管理', requiresAdmin: true },
      },
      {
        path: '/task-plugins',
        component: () => import('@/views/admin/TaskPluginsView.vue'),
        meta: { title: '插件', requiresAdmin: true },
      },
      {
        path: '/request-processing',
        component: () => import('@/views/admin/RequestProcessingView.vue'),
        meta: { title: '请求处理', requiresAdmin: true },
      },
      {
        path: '/system-info',
        component: () => import('@/views/admin/SystemInfoView.vue'),
        meta: { title: '系统信息', requiresAdmin: true },
      },
      {
        path: '/system-settings',
        redirect: '/system-settings/site',
        meta: { requiresAdmin: true },
      },
      {
        name: 'system-settings',
        path: '/system-settings/:group/:section?',
        component: () => import('@/views/admin/SystemSettingsView.vue'),
        meta: { title: '系统设置', requiresAdmin: true },
      },
      { path: '/403', component: () => import('@/views/ForbiddenView.vue') },
    ],
  },
  { path: '/:pathMatch(.*)*', component: () => import('@/views/NotFoundView.vue') },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  },
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (!auth.bootstrapped) {
    await auth.bootstrap()
  }

  if (to.meta.requiresAuth && !auth.isSignedIn) {
    return { path: '/sign-in', query: { redirect: to.fullPath } }
  }

  if (to.meta.guestOnly && auth.isSignedIn) {
    return { path: '/dashboard' }
  }

  if (to.meta.requiresAdmin && !auth.isAdmin) {
    toast.error('需要管理员权限')
    return { path: '/403' }
  }

  return true
})

export default router
