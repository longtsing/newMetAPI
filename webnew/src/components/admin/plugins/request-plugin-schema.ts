/**
 * 请求处理插件的配置 schema 与表单字段生成逻辑。
 * 编辑器保留用户输入的原始文本，直到保存时才解析为配置对象。
 */

export type RequestPluginConfigField = {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'
  title?: string | Record<string, string>
  description?: string | Record<string, string>
  default?: unknown
  examples?: unknown[]
  format?: 'textarea' | 'keywords' | 'regex' | 'json' | 'url' | 'password'
  pattern?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  unit?: 'byte' | 'pixel' | 'character' | 'second'
  enum?: (string | number)[]
  enumTitles?: (string | Record<string, string>)[]
  items?: RequestPluginConfigField
  minItems?: number
  maxItems?: number
  uniqueItems?: boolean
  visibleWhen?: Record<string, (string | number | boolean)[]>
  properties?: Record<string, RequestPluginConfigField>
  required?: string[]
  additionalProperties?: RequestPluginConfigField
}

export type RequestPluginConfigSchema = {
  type: 'object'
  properties: Record<string, RequestPluginConfigField>
  required?: string[]
}

/** 配置对象的字段集合，既可以是完整 schema，也可以是行项目的 items。 */
export type RequestPluginConfigShape = {
  properties?: Record<string, RequestPluginConfigField>
  required?: string[]
}

type PluginFieldChoiceKind = 'boolean' | 'enum' | 'enumList' | 'modelValues'
type PluginFieldTextKind = 'lines' | 'rows' | 'json' | 'textarea'
type PluginFieldScalarKind = 'bytes' | 'number' | 'text'

export type RequestPluginFieldKind =
  | PluginFieldChoiceKind
  | PluginFieldTextKind
  | PluginFieldScalarKind

export type RequestPluginConfigRow = { key: string; values: Record<string, unknown> }
export type RequestPluginConfigDraft = Record<string, unknown>
export type RequestPluginFieldError = { message: string; values?: Record<string, string | number> }

const BYTE_SCALES = [
  { label: 'B', scale: 1 },
  { label: 'KB', scale: 1000 },
  { label: 'MB', scale: 1000 * 1000 },
]

let rowKeySeed = 0
export function newConfigRow(values: Record<string, unknown>): RequestPluginConfigRow {
  rowKeySeed += 1
  return { key: `row-${rowKeySeed}`, values }
}

export function localizedText(value: string | Record<string, string> | undefined, lang = 'zh'): string {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value[lang] ?? value.zh ?? value.en ?? Object.values(value)[0] ?? ''
}

export function fieldKind(field: RequestPluginConfigField): RequestPluginFieldKind {
  if (field.type === 'boolean') return 'boolean'
  if (field.enum?.length && field.type !== 'array' && field.type !== 'object') return 'enum'
  if (field.type === 'number' || field.type === 'integer') return field.unit === 'byte' ? 'bytes' : 'number'
  if (field.type === 'string') return field.format === 'textarea' || field.format === 'keywords' ? 'textarea' : 'text'
  if (field.type === 'array' && field.items?.type === 'string') return field.items.enum?.length ? 'enumList' : 'lines'
  const itemFields = Object.values(field.items?.properties ?? {})
  if (
    field.type === 'array' &&
    field.items?.type === 'object' &&
    itemFields.length > 0 &&
    itemFields.every((item) => item.type !== 'array' && item.type !== 'object')
  ) return 'rows'
  const valueType = field.additionalProperties?.type
  if (field.type === 'object' && !field.properties && valueType !== undefined && valueType !== 'array' && valueType !== 'object') return 'modelValues'
  return 'json'
}

export function modelValueShape(field: RequestPluginConfigField) {
  return {
    properties: {
      model: { type: 'string' as const, title: 'Model' },
      ...(field.additionalProperties && { value: field.additionalProperties }),
    },
    required: ['model', 'value'],
  }
}

export function configDefaults(schema: RequestPluginConfigShape | undefined): Record<string, unknown> {
  const config: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(schema?.properties ?? {})) {
    if (field.default !== undefined) {
      config[name] = typeof field.default === 'object' && field.default !== null
        ? JSON.parse(JSON.stringify(field.default))
        : field.default
    }
  }
  return config
}

export function toDraft(schema: RequestPluginConfigShape | undefined, config: Record<string, unknown>): RequestPluginConfigDraft {
  const draft: RequestPluginConfigDraft = {}
  for (const [name, field] of Object.entries(schema?.properties ?? {})) {
    const value = config[name]
    switch (fieldKind(field)) {
      case 'enum':
        draft[name] = value
        break
      case 'boolean':
        draft[name] = value === true
        break
      case 'enumList':
        draft[name] = Array.isArray(value) ? value.map(String) : []
        break
      case 'lines':
        draft[name] = Array.isArray(value) ? value.join('\n') : ''
        break
      case 'rows':
        draft[name] = (Array.isArray(value) ? value : []).map((item) =>
          newConfigRow(toDraft(field.items, isRecord(item) ? item : {}))
        )
        break
      case 'modelValues':
        draft[name] = Object.entries(isRecord(value) ? value : {}).map(([model, item]) =>
          newConfigRow(toDraft(modelValueShape(field), { model, value: item }))
        )
        break
      case 'json':
        draft[name] = value === undefined ? '' : JSON.stringify(value, null, 2)
        break
      case 'bytes': {
        const bytes = typeof value === 'number' ? value : undefined
        const unit = [...BYTE_SCALES].reverse().find((item) => bytes !== undefined && bytes % item.scale === 0)
        const scale = bytes ? (unit?.scale ?? 1) : 1000
        draft[name] = { amount: bytes === undefined ? '' : String(bytes / scale), scale }
        break
      }
      default:
        draft[name] = value === undefined || value === null ? '' : String(value)
    }
  }
  return draft
}

export function fieldVisible(
  field: RequestPluginConfigField,
  siblings: Record<string, RequestPluginConfigField>,
  draft: RequestPluginConfigDraft
): boolean {
  for (const [name, values] of Object.entries(field.visibleWhen ?? {})) {
    const sibling = siblings[name]
    let current: unknown = draft[name]
    if (current === undefined || current === '') current = sibling?.default
    if (typeof current === 'string' && (sibling?.type === 'number' || sibling?.type === 'integer')) current = Number(current)
    if (!values.some((value) => value === current)) return false
  }
  return true
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUrl(text: string): boolean {
  try {
    const url = new URL(text)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.username === '' && url.password === '' && url.hash === ''
  } catch {
    return false
  }
}

function formatBytes(value: number): string {
  if (value >= 1000 * 1000) return `${value / (1000 * 1000)} MB`
  if (value >= 1000) return `${value / 1000} KB`
  return `${value} B`
}

function parseText(
  field: RequestPluginConfigField,
  kind: RequestPluginFieldKind,
  text: string,
  scale: number
): { value?: unknown; error?: RequestPluginFieldError } {
  if (kind === 'json') {
    try {
      return { value: JSON.parse(text) }
    } catch {
      return { error: { message: '不是合法的 JSON' } }
    }
  }
  if (kind !== 'number' && kind !== 'bytes') {
    if (field.format === 'url' && text && !isUrl(text)) return { error: { message: '请输入以 http:// 或 https:// 开头的完整地址' } }
    const length = field.minLength === undefined && (field.maxLength === undefined || text.length <= field.maxLength)
      ? text.length
      : [...text].length
    if (field.maxLength !== undefined && length > field.maxLength) return { error: { message: `最多输入 ${field.maxLength} 个字符` } }
    if (field.minLength !== undefined && length < field.minLength) return { error: { message: `至少输入 ${field.minLength} 个字符` } }
    return { value: text }
  }
  const number = Number(text) * scale
  if (!Number.isFinite(number)) return { error: { message: '请输入数字' } }
  if (field.type === 'integer' && !Number.isInteger(number)) return { error: { message: '请输入整数' } }
  const bound = (value: number) => (kind === 'bytes' ? formatBytes(value) : String(value))
  if (field.minimum !== undefined && number < field.minimum) return { error: { message: `至少为 ${bound(field.minimum)}` } }
  if (field.maximum !== undefined && number > field.maximum) return { error: { message: `最多为 ${bound(field.maximum)}` } }
  return { value: number }
}

export function fromDraft(
  schema: RequestPluginConfigShape | undefined,
  draft: RequestPluginConfigDraft,
  prefix = ''
): { config: Record<string, unknown>; errors: Record<string, RequestPluginFieldError> } {
  const config: Record<string, unknown> = {}
  const errors: Record<string, RequestPluginFieldError> = {}
  const properties = schema?.properties ?? {}
  const required = new Set(schema?.required ?? [])
  for (const [name, field] of Object.entries(properties)) {
    const path = prefix + name
    const fieldErrors: Record<string, RequestPluginFieldError> = {}
    const value = draft[name]
    const kind = fieldKind(field)
    let empty = false
    if (kind === 'boolean' || kind === 'enumList') {
      config[name] = value
    } else if (kind === 'enum') {
      empty = value === undefined || value === ''
      if (!empty) config[name] = value
    } else if (kind === 'rows') {
      const rows = Array.isArray(value) ? (value as RequestPluginConfigRow[]) : []
      config[name] = rows.map((row) => {
        const parsed = fromDraft(field.items, row.values, `${path}.${row.key}.`)
        Object.assign(fieldErrors, parsed.errors)
        return parsed.config
      })
    } else if (kind === 'modelValues') {
      const rows = Array.isArray(value) ? (value as RequestPluginConfigRow[]) : []
      const values: Record<string, unknown> = {}
      for (const row of rows) {
        const parsed = fromDraft(modelValueShape(field), row.values, `${path}.${row.key}.`)
        Object.assign(fieldErrors, parsed.errors)
        const model = parsed.config.model
        if (typeof model !== 'string' || parsed.config.value === undefined) continue
        if (Object.prototype.hasOwnProperty.call(values, model)) {
          fieldErrors[`${path}.${row.key}.model`] = { message: '该模型已设置' }
          continue
        }
        values[model] = parsed.config.value
      }
      if (Object.keys(values).length) config[name] = values
    } else if (kind === 'lines') {
      const lines = (typeof value === 'string' ? value : '').split('\n').map((line) => line.trim()).filter(Boolean)
      if (lines.length) config[name] = lines
    } else {
      let text = typeof value === 'string' ? value : ''
      let scale = 1
      if (kind === 'bytes') {
        const bytes = value as { amount?: string; scale?: number } | undefined
        text = bytes?.amount ?? ''
        scale = bytes?.scale ?? 1
      }
      empty = !text.trim()
      if (!empty) {
        const parsed = parseText(field, kind, text, scale)
        if (parsed.error) fieldErrors[path] = parsed.error
        else config[name] = parsed.value
      }
    }
    if (empty && required.has(name)) fieldErrors[path] = { message: '此项为必填' }
    if (fieldVisible(field, properties, draft)) Object.assign(errors, fieldErrors)
  }
  return { config, errors }
}

export const DRY_RUN_FORMATS = [
  { value: 'openai', label: 'OpenAI Chat Completions', model: 'gpt-4.1-mini' },
  { value: 'openai_responses', label: 'OpenAI Responses', model: 'gpt-4.1-mini' },
  { value: 'claude', label: 'Claude Messages', model: 'claude-sonnet-4-5' },
  { value: 'gemini', label: 'Gemini', model: 'gemini-2.5-flash' },
]

export function dryRunPath(format: string, model: string): string {
  if (format === 'openai_responses') return '/v1/responses'
  if (format === 'claude') return '/v1/messages'
  if (format === 'gemini') return `/v1beta/models/${model}:generateContent`
  return '/v1/chat/completions'
}

const EXAMPLE_PROMPT = 'My email is alice@example.com. Summarize the attached sales notes in three bullet points.'

export function dryRunExample(format: string, model: string): Record<string, unknown> {
  if (format === 'openai_responses') {
    return { model, instructions: 'You are a concise assistant.', input: [{ role: 'user', content: EXAMPLE_PROMPT }], reasoning: { effort: 'low' } }
  }
  if (format === 'claude') {
    return { model, max_tokens: 1024, system: 'You are a concise assistant.', messages: [{ role: 'user', content: EXAMPLE_PROMPT }] }
  }
  if (format === 'gemini') {
    return { systemInstruction: { parts: [{ text: 'You are a concise assistant.' }] }, contents: [{ role: 'user', parts: [{ text: EXAMPLE_PROMPT }] }], generationConfig: { maxOutputTokens: 1024 } }
  }
  return { model, messages: [{ role: 'system', content: 'You are a concise assistant.' }, { role: 'user', content: EXAMPLE_PROMPT }], stream: false }
}
