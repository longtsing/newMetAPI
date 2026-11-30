import {
  Activity,
  Box,
  ClipboardList,
  CreditCard,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  PlugZap,
  Radio,
  ServerCog,
  Settings,
  ShieldCheck,
  Ticket,
  User,
  Users,
  Wallet,
  Workflow,
} from 'lucide-vue-next'
import type { Component } from 'vue'

export interface NavItem {
  title: string
  url?: string
  icon: Component
  adminOnly?: boolean
  superAdminOnly?: boolean
  activeUrls?: string[]
}

export interface NavGroup {
  id: string
  title: string
  items: NavItem[]
}

/** 侧栏导航分组的定义。 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'chat',
    title: '实验场',
    items: [
      { title: '实验场', url: '/playground', icon: FlaskConical },
    ],
  },
  {
    id: 'general',
    title: '通用',
    items: [
      { title: '概览', url: '/dashboard/overview', icon: Activity, activeUrls: ['/dashboard'] },
      { title: '数据看板', url: '/dashboard/models', icon: LayoutDashboard },
      { title: 'API 密钥', url: '/keys', icon: KeyRound },
      { title: '使用日志', url: '/usage-logs/common', icon: FileText, activeUrls: ['/usage-logs', '/usage-logs/drawing'] },
      { title: '审计日志', url: '/audit-logs', icon: ClipboardList },
      { title: '任务日志', url: '/task-logs', icon: ListTodo },
    ],
  },
  {
    id: 'personal',
    title: '个人',
    items: [
      { title: '钱包', url: '/wallet', icon: Wallet },
      { title: '个人资料', url: '/profile', icon: User },
      { title: '安全与访问', url: '/security', icon: ShieldCheck },
    ],
  },
  {
    id: 'admin',
    title: '管理',
    items: [
      { title: '渠道', url: '/channels', icon: Radio, adminOnly: true },
      { title: '模型', url: '/models', icon: Box, adminOnly: true },
      { title: '用户', url: '/users', icon: Users, adminOnly: true },
      { title: '兑换码', url: '/redemption-codes', icon: Ticket, adminOnly: true },
      { title: '订阅', url: '/subscriptions', icon: CreditCard, adminOnly: true },
      { title: '系统信息', url: '/system-info', icon: ServerCog, superAdminOnly: true },
      { title: '插件', url: '/task-plugins', icon: PlugZap, superAdminOnly: true },
      { title: '请求处理', url: '/request-processing', icon: Workflow, superAdminOnly: true },
      { title: '系统设置', url: '/system-settings/site', icon: Settings, superAdminOnly: true, activeUrls: ['/system-settings'] },
    ],
  },
]

export function navItemVisible(item: NavItem, isAdmin: boolean, isRoot: boolean): boolean {
  if (item.superAdminOnly) return isRoot
  if (item.adminOnly) return isAdmin
  return true
}

export function navItemActive(item: NavItem, path: string): boolean {
  const urls = item.url ? [item.url, ...(item.activeUrls ?? [])] : item.activeUrls ?? []
  return urls.some((url) => path === url || path.startsWith(`${url}/`))
}
