import { reactive } from 'vue'

export type ToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info'

export interface ToastItem {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

let seed = 0

export const toastState = reactive<{ items: ToastItem[] }>({ items: [] })

function push(title: string, variant: ToastVariant = 'default', description?: string) {
  const id = ++seed
  toastState.items.push({ id, title, description, variant })
  window.setTimeout(() => dismiss(id), 4000)
  return id
}

export function dismiss(id: number) {
  const index = toastState.items.findIndex((item) => item.id === id)
  if (index >= 0) toastState.items.splice(index, 1)
}

export const toast = {
  show: (title: string, description?: string) => push(title, 'default', description),
  success: (title: string, description?: string) => push(title, 'success', description),
  error: (title: string, description?: string) => push(title, 'error', description),
  warning: (title: string, description?: string) => push(title, 'warning', description),
  info: (title: string, description?: string) => push(title, 'info', description),
}

export function toastFromError(error: unknown, fallback = '操作失败') {
  const message = error instanceof Error && error.message ? error.message : fallback
  toast.error(message)
}
