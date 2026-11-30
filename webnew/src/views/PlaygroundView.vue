<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ArrowDown,
  BarChart3,
  Code2,
  Copy,
  Download,
  FileText,
  Globe,
  GraduationCap,
  ImagePlus,
  Loader2,
  MessageSquare,
  Mic,
  Pencil,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-vue-next'

import ReasoningBlock from '@/components/lab/ReasoningBlock.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import AppTextarea from '@/components/ui/AppTextarea.vue'
import { api, getFreshAccessToken } from '@/lib/api'
import {
  blobToWav,
  classifyModel,
  formatDuration,
  hexToBytes,
  type LabMode,
  type LabModelMeta,
} from '@/lib/audio-utils'
import { parseThinkTags } from '@/lib/chat-reasoning'
import { renderMarkdown } from '@/lib/rich-content'
import { toast } from '@/lib/toast'

interface ContentPart {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string }
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string | ContentPart[]
  reasoning?: string
  reasoningStartedAt?: number
  reasoningEndedAt?: number
  reasoningDurationMs?: number
  createdAt?: number
  durationMs?: number
  pending?: boolean
}

interface Attachment {
  name: string
  url: string
}

interface TokenItem {
  id: number
  name: string
  status: number
}

interface AsrResult {
  id: string
  name: string
  text: string
  duration?: number
}

interface TtsResult {
  id: string
  text: string
  url: string
  format: string
}

const starterPrompts = [
  { icon: BarChart3, text: '分析一组数据并给出结论' },
  { icon: FileText, text: '帮我总结一段文字的要点' },
  { icon: Code2, text: '写一段 TypeScript 工具函数' },
  { icon: GraduationCap, text: '制定一份学习计划' },
]

const modeOptions: { label: string; value: LabMode; icon: typeof MessageSquare }[] = [
  { label: '对话', value: 'chat', icon: MessageSquare },
  { label: '语音识别', value: 'asr', icon: Mic },
  { label: '语音合成', value: 'tts', icon: Volume2 },
]

const voicePresets = [
  'male-qn-qingse',
  'female-tianmei',
  'English_Graceful_Lady',
  'presenter_female',
]

const languageOptions = [
  { label: '自动检测', value: 'auto' },
  { label: '中文', value: 'zh' },
  { label: '英语', value: 'en' },
  { label: '日语', value: 'ja' },
  { label: '韩语', value: 'ko' },
]

const formatOptions = [
  { label: 'MP3', value: 'mp3' },
  { label: 'WAV', value: 'wav' },
  { label: 'FLAC', value: 'flac' },
]

const models = ref<string[]>([])
const modelMeta = ref<Record<string, LabModelMeta>>({})
const groups = ref<{ label: string; value: string }[]>([])
const model = ref('')
const group = ref('default')
const mode = ref<LabMode>('chat')

const systemPrompt = ref('')
const temperature = ref(0.7)
const maxTokens = ref(1024)
const webSearch = ref(false)
const input = ref('')
const messages = ref<ChatMessage[]>([])
const attachments = ref<Attachment[]>([])
const sending = ref(false)
const errorText = ref('')
const controller = ref<AbortController | null>(null)
const scrollBox = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const paramsOpen = ref(false)
const paramsPanel = ref<HTMLElement | null>(null)
const paramsTrigger = ref<HTMLElement | null>(null)
const showScrollDown = ref(false)
const confirmClear = ref(false)
const editingIndex = ref<number | null>(null)
const editDraft = ref('')

// 音频接口密钥（/v1 音频端点使用 API Key，而不是登录会话）
const audioKeyInput = ref(sessionStorage.getItem('lab_audio_key') ?? '')

const asrFile = ref<File | null>(null)
const asrPreviewUrl = ref('')
const asrFileInput = ref<HTMLInputElement | null>(null)
const asrLanguage = ref('auto')
const asrBusy = ref(false)
const asrError = ref('')
const asrResults = ref<AsrResult[]>([])
const recording = ref(false)
let mediaRecorder: MediaRecorder | null = null
let recordStream: MediaStream | null = null
let recordedChunks: Blob[] = []

const ttsInput = ref('')
const ttsVoice = ref('male-qn-qingse')
const ttsFormat = ref('mp3')
const ttsSpeed = ref(1)
const ttsBusy = ref(false)
const ttsError = ref('')
const ttsResults = ref<TtsResult[]>([])

let messageSeq = 0
function nextId() {
  messageSeq += 1
  return `msg-${Date.now()}-${messageSeq}`
}

const canSend = computed(
  () => (input.value.trim().length > 0 || attachments.value.length > 0) && !!model.value && !sending.value,
)
/** 每个模式只显示归入该模式的模型（大语言模型→对话，音频模型→识别/合成）。 */
const modelOptions = computed(() =>
  models.value
    .filter((item) => classifyModel(item, modelMeta.value[item]) === mode.value)
    .map((item) => ({ label: item, value: item })),
)
const paramCount = computed(() => 2 + (systemPrompt.value.trim() ? 1 : 0))
const activeModeLabel = computed(
  () => modeOptions.find((item) => item.value === mode.value)?.label ?? '对话',
)

function classify(name: string): LabMode {
  return classifyModel(name, modelMeta.value[name])
}

function switchMode(next: LabMode) {
  if (mode.value !== next) {
    mode.value = next
    paramsOpen.value = false
  }
  // 当前模型不在目标模式时，自动切到该模式下的第一个模型
  if (!model.value || classify(model.value) !== next) {
    const target = models.value.find((item) => classify(item) === next)
    model.value = target ?? ''
  }
}

function textOf(content: string | ContentPart[]) {
  if (typeof content === 'string') return content
  return content.find((part) => part.type === 'text')?.text ?? ''
}

function imagesOf(content: string | ContentPart[]) {
  if (typeof content === 'string') return []
  return content
    .filter((part) => part.type === 'image_url' && part.image_url?.url)
    .map((part) => part.image_url!.url)
}

/** 思考独立成块：兼容 reasoning_content 字段和正文里的 <think> 标签。 */
function reasoningOf(message: ChatMessage): string {
  if (message.role !== 'assistant') return ''
  const direct = message.reasoning?.trim() ?? ''
  const embedded = parseThinkTags(textOf(message.content)).reasoning
  if (!embedded) return direct
  if (!direct) return embedded
  // 后端可能同时返回 reasoning_content 与正文 <think> 标签，避免同一段思考显示两遍。
  if (direct === embedded || direct.includes(embedded) || embedded.includes(direct)) {
    return direct.length >= embedded.length ? direct : embedded
  }
  return `${direct}\n\n${embedded}`
}

function visibleContentOf(message: ChatMessage): string {
  return parseThinkTags(textOf(message.content)).visibleContent
}

function isReasoningStreaming(message: ChatMessage): boolean {
  return !!message.pending && !!message.reasoningStartedAt && !message.reasoningEndedAt
}

function reasoningDurationMs(message: ChatMessage): number {
  if (message.reasoningDurationMs !== undefined) return message.reasoningDurationMs
  if (message.reasoningStartedAt && message.reasoningEndedAt) {
    return message.reasoningEndedAt - message.reasoningStartedAt
  }
  return 0
}

function messageTime(timestamp?: number): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return ''
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(timestamp))
}

function responseTime(durationMs?: number): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return ''
  return durationMs < 1000
    ? `${Math.max(1, Math.round(durationMs))}ms`
    : `${(durationMs / 1000).toFixed(2)}s`
}

async function load() {
  try {
    const [modelsRes, groupsRes, pricingRes] = await Promise.all([
      api.get<{ success: boolean; data?: string[] }>('/api/user/models'),
      api.get<{ success: boolean; data?: Record<string, unknown> }>('/api/user/self/groups').catch(() => null),
      api.get<{
        success?: boolean
        data?: (LabModelMeta & { model_name: string })[]
      }>('/api/pricing', undefined, { skipAuthHandler: true }).catch(() => null),
    ])
    const allModels = Array.isArray(modelsRes.data) ? modelsRes.data : []
    models.value = allModels

    // 用定价目录补全模型元数据，作为类型判断的可靠依据
    const metaMap: Record<string, LabModelMeta> = {}
    for (const item of pricingRes?.data ?? []) {
      if (item?.model_name) {
        metaMap[item.model_name] = {
          supported_endpoint_types: item.supported_endpoint_types?.map((endpoint) => String(endpoint)),
          tags: item.tags,
          description: item.description,
          capabilities: item.capabilities,
          input_modalities: item.input_modalities,
          output_modalities: item.output_modalities,
        }
      }
    }
    modelMeta.value = metaMap

    if (!model.value) {
      const chatModel = allModels.find((name) => classify(name) === 'chat')
      model.value = chatModel ?? allModels[0] ?? ''
    }
    mode.value = classify(model.value)

    const raw = groupsRes?.data
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      groups.value = Object.keys(raw).map((key) => ({ label: key, value: key }))
      if (groups.value.length && !groups.value.some((item) => item.value === group.value)) {
        group.value = groups.value[0]!.value
      }
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '加载实验场配置失败')
  }
}

function scrollToBottom() {
  nextTick(() => {
    if (scrollBox.value) scrollBox.value.scrollTop = scrollBox.value.scrollHeight
  })
}

function onScroll() {
  const box = scrollBox.value
  if (!box) return
  showScrollDown.value = box.scrollHeight - box.scrollTop - box.clientHeight > 140
}

function clearConversation() {
  controller.value?.abort()
  messages.value = []
  attachments.value = []
  input.value = ''
  errorText.value = ''
  editingIndex.value = null
  confirmClear.value = false
}

function pickImages() {
  fileInput.value?.click()
}

function onFilesSelected(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files ?? [])
  ;(event.target as HTMLInputElement).value = ''
  if (!files.length) return
  const images = files.filter((file) => file.type.startsWith('image/'))
  if (!images.length) {
    toast.error('请选择图片文件')
    return
  }
  for (const file of images) {
    if (file.size > 5 * 1024 * 1024) {
      toast.error(`${file.name} 超过 5MB，已跳过`)
      continue
    }
    if (attachments.value.length >= 6) {
      toast.error('最多附加 6 张图片')
      break
    }
    const reader = new FileReader()
    reader.onload = () => {
      attachments.value = [
        ...attachments.value,
        { name: file.name, url: String(reader.result ?? '') },
      ]
    }
    reader.readAsDataURL(file)
  }
}

function removeAttachment(index: number) {
  attachments.value = attachments.value.filter((_, i) => i !== index)
}

function pushPendingAssistant() {
  const assistant: ChatMessage = {
    id: nextId(),
    role: 'assistant',
    content: '',
    createdAt: Date.now(),
    pending: true,
  }
  messages.value.push(assistant)
  return assistant
}

async function streamAssistant() {
  const assistant = messages.value[messages.value.length - 1]
  if (!assistant || assistant.role !== 'assistant') return

  errorText.value = ''
  sending.value = true
  const requestStartedAt = Date.now()
  controller.value = new AbortController()
  scrollToBottom()

  let accessToken = ''
  try {
    accessToken = (await getFreshAccessToken()) ?? ''
    if (!accessToken) throw new Error('登录状态已失效，请重新登录')
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '无法获取登录状态'
    assistant.content = errorText.value
    assistant.pending = false
    assistant.durationMs = Date.now() - requestStartedAt
    sending.value = false
    controller.value = null
    toast.error(errorText.value)
    return
  }

  const payloadMessages = [
    ...(systemPrompt.value.trim()
      ? [{ role: 'system', content: systemPrompt.value.trim() }]
      : []),
    ...messages.value
      .filter((item) => !item.pending)
      .map((item) => ({ role: item.role, content: item.content })),
  ]

  const body: Record<string, unknown> = {
    model: model.value,
    group: group.value || 'default',
    messages: payloadMessages,
    stream: true,
    temperature: Number(temperature.value),
    max_tokens: Number(maxTokens.value),
  }
  if (webSearch.value) body.web_search_options = { search_context_size: 'low' }

  try {
    const response = await fetch('/pg/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
      signal: controller.value.signal,
    })

    if (!response.ok || !response.body) {
      const text = await response.text()
      throw new Error(text || `请求失败（HTTP ${response.status}）`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const data = trimmed.slice(5).trim()
        if (data === '[DONE]') continue
        try {
          const json = JSON.parse(data)
          if (!json.choices?.length) {
            const reason = json.base_resp?.status_msg || json.error?.message
            if (reason) throw new Error(reason)
            continue
          }
          const delta = json.choices[0]?.delta
          const reasoning = delta?.reasoning_content ?? delta?.reasoning
          if (reasoning) {
            if (!assistant.reasoningStartedAt) assistant.reasoningStartedAt = Date.now()
            assistant.reasoning = (assistant.reasoning ?? '') + reasoning
          }
          if (delta?.content) {
            assistant.content += delta.content
            // 兼容把思考直接写进正文 <think> 标签的上游
            const streamedText = textOf(assistant.content)
            if (!assistant.reasoningStartedAt && streamedText.includes('<think>')) {
              assistant.reasoningStartedAt = Date.now()
            }
            const thinkClosed = streamedText.includes('</think>')
            const independentReasoning =
              !!assistant.reasoning && !streamedText.includes('<think>')
            if (
              assistant.reasoningStartedAt &&
              !assistant.reasoningEndedAt &&
              (thinkClosed || independentReasoning)
            ) {
              assistant.reasoningEndedAt = Date.now()
              assistant.reasoningDurationMs =
                assistant.reasoningEndedAt - assistant.reasoningStartedAt
            }
            scrollToBottom()
          }
        } catch (error) {
          if (error instanceof Error && error.message && !error.message.startsWith('Unexpected')) throw error
          // 忽略非 JSON 心跳
        }
      }
    }
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      assistant.content += '\n\n（已停止生成）'
    } else {
      errorText.value = error instanceof Error ? error.message : '调用失败'
      assistant.content = assistant.content || '调用失败，请检查模型与参数配置。'
      toast.error(errorText.value)
    }
  } finally {
    if (assistant.reasoningStartedAt && !assistant.reasoningEndedAt) {
      assistant.reasoningEndedAt = Date.now()
      assistant.reasoningDurationMs =
        assistant.reasoningEndedAt - assistant.reasoningStartedAt
    }
    assistant.pending = false
    assistant.durationMs = Date.now() - requestStartedAt
    sending.value = false
    controller.value = null
    scrollToBottom()
  }
}

async function send() {
  if (!canSend.value) return
  const text = input.value.trim()
  const images = attachments.value.map((item) => item.url)

  const content: string | ContentPart[] = images.length
    ? [
        ...(text ? [{ type: 'text' as const, text }] : []),
        ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
      ]
    : text

  messages.value.push({ id: nextId(), role: 'user', content, createdAt: Date.now() })
  pushPendingAssistant()
  input.value = ''
  attachments.value = []
  editingIndex.value = null
  await streamAssistant()
}

function sendPrompt(prompt: string) {
  input.value = prompt
  void send()
}

function onComposerKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void send()
  }
}

function stop() {
  controller.value?.abort()
}

async function copyText(text: string, successMessage = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(successMessage)
  } catch {
    toast.error('复制失败，请手动选择文本')
  }
}

function copyMessage(message: ChatMessage) {
  void copyText(textOf(message.content))
}

function startEdit(index: number) {
  const message = messages.value[index]
  if (!message || sending.value) return
  editDraft.value = textOf(message.content)
  editingIndex.value = index
}

async function applyEdit(index: number, resend: boolean) {
  const message = messages.value[index]
  const text = editDraft.value.trim()
  if (!message || !text) return
  message.content = text
  editingIndex.value = null
  if (resend) {
    messages.value = messages.value.slice(0, index + 1)
    pushPendingAssistant()
    await streamAssistant()
  }
}

function deleteMessage(index: number) {
  messages.value.splice(index, 1)
  if (editingIndex.value === index) editingIndex.value = null
}

async function regenerate(index: number) {
  if (sending.value) return
  const message = messages.value[index]
  if (!message || message.role !== 'assistant') return
  const previous = messages.value.slice(0, index).map((item) => item.role).lastIndexOf('user')
  if (previous < 0) return
  messages.value = messages.value.slice(0, index)
  pushPendingAssistant()
  await streamAssistant()
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as Node
  if (paramsPanel.value?.contains(target) || paramsTrigger.value?.contains(target)) return
  paramsOpen.value = false
}

function persistAudioKey() {
  const key = audioKeyInput.value.trim()
  if (key) sessionStorage.setItem('lab_audio_key', key)
  else sessionStorage.removeItem('lab_audio_key')
}

async function resolveAudioKey(): Promise<string> {
  const typed = audioKeyInput.value.trim()
  if (typed) {
    persistAudioKey()
    return typed
  }

  try {
    const response = await api.get<{
      success: boolean
      data?: TokenItem[] | { items?: TokenItem[] }
    }>('/api/token/', { p: 1, size: 20 })
    const payload = response.data
    const items = Array.isArray(payload) ? payload : (payload?.items ?? [])
    const token = items.find((item) => item.status === 1) ?? items[0]
    if (!token) {
      throw new Error('未找到可用 API 密钥，请先创建密钥或在下方粘贴')
    }
    const keyResponse = await api.post<{ success: boolean; data?: { key?: string } }>(
      `/api/token/${token.id}/key`,
    )
    const key = keyResponse.data?.key ?? ''
    if (!key) throw new Error('读取 API 密钥失败，请手动粘贴')
    audioKeyInput.value = key
    persistAudioKey()
    return key
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取 API 密钥失败'
    throw new Error(`${message}（也可在「API 密钥」页创建后粘贴到下方）`)
  }
}

function setAsrFile(file: File | null) {
  if (asrPreviewUrl.value) URL.revokeObjectURL(asrPreviewUrl.value)
  asrFile.value = file
  asrPreviewUrl.value = file ? URL.createObjectURL(file) : ''
  asrError.value = ''
}

function onAsrFileSelected(event: Event) {
  const inputElement = event.target as HTMLInputElement
  const file = inputElement.files?.[0]
  inputElement.value = ''
  if (!file) return
  if (!file.type.startsWith('audio/')) {
    toast.error('请选择音频文件')
    return
  }
  if (file.size > 50 * 1024 * 1024) {
    toast.error('音频文件不能超过 50MB')
    return
  }
  setAsrFile(file)
}

function onAsrDrop(event: DragEvent) {
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  if (!file.type.startsWith('audio/')) {
    toast.error('请选择音频文件')
    return
  }
  if (file.size > 50 * 1024 * 1024) {
    toast.error('音频文件不能超过 50MB')
    return
  }
  setAsrFile(file)
}

async function toggleRecording() {
  if (recording.value) {
    mediaRecorder?.stop()
    return
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    toast.error('当前浏览器不支持录音')
    return
  }
  try {
    recordStream = await navigator.mediaDevices.getUserMedia({ audio: true })
    mediaRecorder = new MediaRecorder(recordStream)
    recordedChunks = []
    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordedChunks.push(event.data)
    }
    mediaRecorder.onstop = async () => {
      recordStream?.getTracks().forEach((track) => track.stop())
      recordStream = null
      recording.value = false
      if (!recordedChunks.length) return
      try {
        const raw = new Blob(recordedChunks, { type: mediaRecorder?.mimeType || 'audio/webm' })
        const wav = await blobToWav(raw)
        setAsrFile(new File([wav], `录音-${Date.now()}.wav`, { type: 'audio/wav' }))
        toast.success('录音已转换并载入')
      } catch {
        toast.error('录音转换失败，请改用上传音频文件')
      }
    }
    mediaRecorder.start()
    recording.value = true
  } catch {
    toast.error('无法访问麦克风，请检查浏览器权限')
  }
}

async function transcribeAudio() {
  if (!asrFile.value || asrBusy.value) {
    toast.error('请先选择或录制音频')
    return
  }
  asrBusy.value = true
  asrError.value = ''
  try {
    const key = await resolveAudioKey()
    const formData = new FormData()
    formData.append('model', model.value || 'asr-1.0')
    formData.append('response_format', 'json')
    if (asrLanguage.value !== 'auto') formData.append('language', asrLanguage.value)
    formData.append('file', asrFile.value, asrFile.value.name)

    const response = await fetch('/v1/audio/translations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: formData,
    })
    const raw = await response.text()
    let payload: Record<string, unknown> = {}
    try {
      payload = JSON.parse(raw) as Record<string, unknown>
    } catch {
      payload = { text: raw }
    }
    if (!response.ok) {
      const nested = payload.error as { message?: string } | undefined
      throw new Error(nested?.message || (payload.base_resp as { status_msg?: string } | undefined)?.status_msg || raw || `HTTP ${response.status}`)
    }
    const text = String(payload.text ?? (payload.data as { text?: string } | undefined)?.text ?? '')
    if (!text) throw new Error('接口未返回识别文本')
    asrResults.value.unshift({
      id: nextId(),
      name: asrFile.value.name,
      text,
      duration: typeof payload.duration === 'number' ? payload.duration : undefined,
    })
    toast.success('语音识别完成')
  } catch (error) {
    asrError.value = error instanceof Error ? error.message : '语音识别失败'
    toast.error(asrError.value)
  } finally {
    asrBusy.value = false
  }
}

function clearAsrResults() {
  asrResults.value = []
  setAsrFile(null)
  asrError.value = ''
}

function mimeForFormat(format: string) {
  if (format === 'wav') return 'audio/wav'
  if (format === 'flac') return 'audio/flac'
  return 'audio/mpeg'
}

async function synthesizeSpeech() {
  if (!ttsInput.value.trim() || ttsBusy.value) return
  ttsBusy.value = true
  ttsError.value = ''
  try {
    const key = await resolveAudioKey()
    const response = await fetch('/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: model.value || 'speech-2.8-turbo',
        input: ttsInput.value.trim(),
        voice: ttsVoice.value.trim() || 'male-qn-qingse',
        response_format: ttsFormat.value,
        speed: Number(ttsSpeed.value),
      }),
    })

    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const json = (await response.json()) as {
        base_resp?: { status_code?: number; status_msg?: string }
        data?: { audio?: string }
        error?: { message?: string }
      }
      if (json.error?.message) throw new Error(json.error.message)
      if (json.base_resp?.status_code && json.base_resp.status_code !== 0) {
        throw new Error(json.base_resp.status_msg || '语音合成失败')
      }
      const audio = json.data?.audio
      if (!audio) throw new Error('响应中没有音频数据')
      if (/^https?:\/\//.test(audio)) {
        ttsResults.value.unshift({
          id: nextId(),
          text: ttsInput.value.trim(),
          url: audio,
          format: ttsFormat.value,
        })
        toast.success('语音合成完成')
        return
      }
      const blob = new Blob([hexToBytes(audio)], { type: mimeForFormat(ttsFormat.value) })
      const url = URL.createObjectURL(blob)
      ttsResults.value.unshift({
        id: nextId(),
        text: ttsInput.value.trim(),
        url,
        format: ttsFormat.value,
      })
      toast.success('语音合成完成')
      return
    }

    if (!response.ok) {
      const text = await response.text()
      throw new Error(text || `请求失败（HTTP ${response.status}）`)
    }
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    ttsResults.value.unshift({
      id: nextId(),
      text: ttsInput.value.trim(),
      url,
      format: ttsFormat.value,
    })
    toast.success('语音合成完成')
  } catch (error) {
    ttsError.value = error instanceof Error ? error.message : '语音合成失败'
    toast.error(ttsError.value)
  } finally {
    ttsBusy.value = false
  }
}

function clearTtsResults() {
  ttsResults.value.forEach((item) => {
    if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
  })
  ttsResults.value = []
  ttsError.value = ''
}

onMounted(() => {
  void load()
  document.addEventListener('click', onDocumentClick)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  controller.value?.abort()
  mediaRecorder?.stop()
  recordStream?.getTracks().forEach((track) => track.stop())
  if (asrPreviewUrl.value) URL.revokeObjectURL(asrPreviewUrl.value)
  ttsResults.value.forEach((item) => {
    if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
  })
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- 对话区域 -->
    <div class="relative min-h-0 flex-1">
      <div class="pointer-events-none absolute top-4 left-1/2 z-20 -translate-x-1/2">
        <div
          class="pointer-events-auto flex items-center gap-1 rounded-full border border-border/70 bg-background/90 p-1 shadow-sm backdrop-blur"
        >
          <button
            v-for="item in modeOptions"
            :key="item.value"
            type="button"
            class="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
            :class="
              mode === item.value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
            @click="switchMode(item.value)"
          >
            <component :is="item.icon" class="size-3.5" />
            {{ item.label }}
          </button>
        </div>
      </div>

      <div ref="scrollBox" class="lab-scroll h-full overflow-y-auto" @scroll.passive="onScroll">
        <!-- 对话模式 -->
        <div v-if="mode === 'chat'" class="mx-auto w-full max-w-4xl px-4 pt-16 pb-6 sm:px-6 sm:pb-8">
          <div
            v-if="!messages.length"
            class="flex min-h-[min(520px,calc(100svh-18rem))] items-center justify-center"
          >
            <div class="grid w-full max-w-2xl gap-5 text-center">
              <div
                class="bg-muted/50 text-muted-foreground mx-auto flex size-11 items-center justify-center rounded-xl border"
              >
                <Sparkles class="size-5" />
              </div>
              <div class="grid gap-2">
                <h2 class="text-xl font-semibold tracking-tight sm:text-2xl">开始一次实验</h2>
                <p class="text-muted-foreground mx-auto max-w-lg text-sm leading-6">
                  选择一个起点，或直接输入你的问题。支持图片输入与联网搜索，回复会实时流式呈现。
                </p>
              </div>
              <div class="grid gap-2 sm:grid-cols-2">
                <button
                  v-for="prompt in starterPrompts"
                  :key="prompt.text"
                  type="button"
                  class="border-border bg-background hover:bg-accent/60 flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors"
                  :disabled="!model"
                  @click="sendPrompt(prompt.text)"
                >
                  <component :is="prompt.icon" class="text-muted-foreground size-4 shrink-0" />
                  <span>{{ prompt.text }}</span>
                </button>
              </div>
            </div>
          </div>

          <div v-else class="space-y-0.5">
            <div
              v-for="(message, index) in messages"
              :key="message.id"
              class="group flex w-full py-2.5"
              :class="message.role === 'user' ? 'justify-end' : 'justify-start'"
            >
              <div
                class="min-w-0"
                :class="
                  message.role === 'user'
                    ? 'w-fit max-w-[85%] sm:max-w-[62ch] md:max-w-[68ch] lg:max-w-[72ch]'
                    : 'w-full max-w-[78ch]'
                "
              >
                <div
                  v-if="editingIndex === index"
                  class="space-y-2 rounded-2xl border border-border bg-background p-3 shadow-sm"
                >
                  <AppTextarea v-model="editDraft" :rows="4" placeholder="编辑消息内容" />
                  <div class="flex flex-wrap justify-end gap-2">
                    <AppButton size="sm" variant="ghost" @click="editingIndex = null">取消</AppButton>
                    <AppButton size="sm" variant="outline" @click="applyEdit(index, false)">保存</AppButton>
                    <AppButton size="sm" :disabled="sending" @click="applyEdit(index, true)">
                      保存并重试
                    </AppButton>
                  </div>
                </div>

                <template v-else>
                  <!-- 助手消息：平铺阅读列，思考独立成可折叠块 -->
                  <template v-if="message.role === 'assistant'">
                    <ReasoningBlock
                      v-if="reasoningOf(message)"
                      :content="reasoningOf(message)"
                      :streaming="isReasoningStreaming(message)"
                      :duration-ms="reasoningDurationMs(message)"
                    />
                    <div
                      v-if="visibleContentOf(message)"
                      class="rich-content text-foreground/90 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 text-[0.95rem] leading-6 break-words"
                      v-html="renderMarkdown(visibleContentOf(message))"
                    />
                    <p
                      v-else-if="!isReasoningStreaming(message)"
                      class="text-muted-foreground flex items-center gap-2 py-2 text-sm"
                    >
                      <Loader2 v-if="message.pending" class="size-3.5 animate-spin" />
                      {{ message.pending ? '正在回复…' : '' }}
                    </p>
                  </template>

                  <!-- 用户消息：紧凑气泡 -->
                  <div
                    v-else
                    class="border-border/70 bg-muted/70 text-foreground rounded-2xl rounded-br-md border px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm shadow-black/5"
                  >
                    <p>{{ textOf(message.content) }}</p>
                    <div v-if="imagesOf(message.content).length" class="mt-2 flex flex-wrap gap-2">
                      <img
                        v-for="(url, imgIndex) in imagesOf(message.content)"
                        :key="imgIndex"
                        :src="url"
                        alt="附加图片"
                        class="size-20 rounded-lg border border-border object-cover"
                      />
                    </div>
                  </div>

                  <div
                    v-if="messageTime(message.createdAt) || responseTime(message.durationMs)"
                    class="text-muted-foreground mt-1 flex min-h-4 items-center gap-1.5 text-[11px] leading-none"
                    :class="message.role === 'user' ? 'justify-end' : ''"
                  >
                    <time v-if="messageTime(message.createdAt)">{{ messageTime(message.createdAt) }}</time>
                    <template v-if="responseTime(message.durationMs)">
                      <span v-if="messageTime(message.createdAt)" aria-hidden="true">·</span>
                      <span>响应时间：{{ responseTime(message.durationMs) }}</span>
                    </template>
                  </div>

                  <div
                    class="mt-1 flex items-center gap-1 transition-opacity"
                    :class="[
                      message.role === 'user' ? 'justify-end' : 'justify-start',
                      sending && index === messages.length - 1 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                    ]"
                  >
                    <button
                      type="button"
                      title="复制"
                      class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      @click="copyMessage(message)"
                    >
                      <Copy class="size-3.5" />
                    </button>
                    <button
                      v-if="message.role === 'user'"
                      type="button"
                      title="编辑"
                      class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      @click="startEdit(index)"
                    >
                      <Pencil class="size-3.5" />
                    </button>
                    <button
                      v-if="message.role === 'assistant'"
                      type="button"
                      title="重新生成"
                      class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                      :disabled="sending"
                      @click="regenerate(index)"
                    >
                      <Sparkles class="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="删除"
                      class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      @click="deleteMessage(index)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>

        <!-- 语音识别模式 -->
        <div v-else-if="mode === 'asr'" class="mx-auto w-full max-w-3xl px-4 pt-16 pb-8 sm:px-6">
          <div class="card-surface rounded-2xl p-5 sm:p-6">
            <div class="flex items-start gap-3">
              <div class="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
                <Mic class="size-5" />
              </div>
              <div>
                <h2 class="text-base font-semibold">语音识别</h2>
                <p class="text-muted-foreground mt-1 text-sm leading-relaxed">
                  上传音频或直接录音，后端使用 <code class="font-mono text-xs">{{ model || 'asr-1.0' }}</code> 返回转写文本。
                </p>
              </div>
            </div>

            <div
              class="border-border hover:border-primary/50 mt-5 rounded-xl border border-dashed p-6 text-center transition-colors"
              @dragover.prevent
              @drop.prevent="onAsrDrop"
            >
              <input
                ref="asrFileInput"
                type="file"
                accept="audio/*"
                class="hidden"
                @change="onAsrFileSelected"
              />
              <button
                type="button"
                class="text-primary hover:underline"
                @click="asrFileInput?.click()"
              >
                选择音频文件
              </button>
              <span class="text-muted-foreground"> 或拖拽到此处，最大 50MB </span>
              <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
                <AppButton
                  size="sm"
                  :variant="recording ? 'destructive' : 'outline'"
                  @click="toggleRecording"
                >
                  <Square v-if="recording" class="size-3.5 fill-current" />
                  <Mic v-else class="size-3.5" />
                  {{ recording ? '停止录音' : '开始录音' }}
                </AppButton>
                <AppSelect v-model="asrLanguage" :options="languageOptions" size="sm" />
              </div>
            </div>

            <div v-if="asrFile" class="mt-4 flex items-center gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
              <audio :src="asrPreviewUrl" controls class="min-w-0 flex-1" />
              <button
                type="button"
                title="移除音频"
                class="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                @click="setAsrFile(null)"
              >
                <X class="size-4" />
              </button>
            </div>

            <div class="mt-5 space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">
                音频接口密钥（用于调用 /v1 音频端点）
              </label>
              <AppInput
                v-model="audioKeyInput"
                type="password"
                placeholder="留空则自动使用账号下第一个 API 密钥"
                @change="persistAudioKey"
              />
              <p class="text-[11px] leading-relaxed text-muted-foreground">
                可在
                <router-link to="/keys" class="text-primary hover:underline">API 密钥</router-link>
                页创建；密钥仅保存在当前浏览器会话中。
              </p>
            </div>
          </div>

          <div
            v-if="asrError"
            class="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {{ asrError }}
          </div>

          <div v-if="asrResults.length" class="mt-5 space-y-3">
            <div v-for="result in asrResults" :key="result.id" class="card-surface rounded-xl p-4">
              <div class="flex items-center justify-between gap-2">
                <p class="truncate text-xs font-medium text-muted-foreground">{{ result.name }}</p>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-muted-foreground">{{ formatDuration(result.duration) }}</span>
                  <button
                    type="button"
                    title="复制文本"
                    class="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    @click="copyText(result.text, '转写文本已复制')"
                  >
                    <Copy class="size-3.5" />
                  </button>
                </div>
              </div>
              <p class="mt-2 text-sm leading-relaxed whitespace-pre-wrap">{{ result.text }}</p>
            </div>
          </div>
          <p v-else class="mt-6 text-center text-xs text-muted-foreground">还没有转写结果</p>
        </div>

        <!-- 语音合成模式 -->
        <div v-else class="mx-auto w-full max-w-3xl px-4 pt-16 pb-8 sm:px-6">
          <div class="card-surface space-y-5 rounded-2xl p-5 sm:p-6">
            <div class="flex items-start gap-3">
              <div class="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
                <Volume2 class="size-5" />
              </div>
              <div>
                <h2 class="text-base font-semibold">语音合成</h2>
                <p class="text-muted-foreground mt-1 text-sm leading-relaxed">
                  输入文本并选择音色，使用 <code class="font-mono text-xs">{{ model || 'speech-2.8-turbo' }}</code> 生成语音。
                </p>
              </div>
            </div>

            <AppTextarea
              v-model="ttsInput"
              :rows="5"
              class="!min-h-32"
              placeholder="输入要合成的文本……"
            />

            <div class="grid gap-4 sm:grid-cols-3">
              <div class="space-y-1.5 sm:col-span-2">
                <label class="text-xs font-medium text-muted-foreground">音色</label>
                <AppInput v-model="ttsVoice" placeholder="例如 male-qn-qingse" />
                <div class="flex flex-wrap gap-1.5 pt-1">
                  <button
                    v-for="voice in voicePresets"
                    :key="voice"
                    type="button"
                    class="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    :class="ttsVoice === voice ? 'border-primary/40 bg-primary/10 text-primary' : ''"
                    @click="ttsVoice = voice"
                  >
                    {{ voice }}
                  </button>
                </div>
              </div>
              <div class="space-y-1.5">
                <label class="text-xs font-medium text-muted-foreground">输出格式</label>
                <AppSelect v-model="ttsFormat" :options="formatOptions" size="sm" />
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium text-muted-foreground">语速</label>
                <span class="font-mono text-xs text-muted-foreground">{{ ttsSpeed.toFixed(1) }}x</span>
              </div>
              <input
                v-model.number="ttsSpeed"
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                class="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-[var(--primary)]"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">
                音频接口密钥（用于调用 /v1 音频端点）
              </label>
              <AppInput
                v-model="audioKeyInput"
                type="password"
                placeholder="留空则自动使用账号下第一个 API 密钥"
                @change="persistAudioKey"
              />
              <p class="text-[11px] leading-relaxed text-muted-foreground">
                可在
                <router-link to="/keys" class="text-primary hover:underline">API 密钥</router-link>
                页创建；密钥仅保存在当前浏览器会话中。
              </p>
            </div>
          </div>

          <div
            v-if="ttsError"
            class="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {{ ttsError }}
          </div>

          <div v-if="ttsResults.length" class="mt-5 space-y-3">
            <div v-for="result in ttsResults" :key="result.id" class="card-surface rounded-xl p-4">
              <p class="line-clamp-2 text-xs text-muted-foreground">{{ result.text }}</p>
              <audio :src="result.url" controls class="mt-3 w-full" />
              <a
                :href="result.url"
                :download="`speech-${result.id}.${result.format}`"
                class="text-primary mt-2 inline-flex items-center gap-1 text-xs hover:underline"
              >
                <Download class="size-3.5" /> 下载音频
              </a>
            </div>
          </div>
          <p v-else class="mt-6 text-center text-xs text-muted-foreground">还没有合成结果</p>
        </div>
      </div>

      <button
        v-if="mode === 'chat' && showScrollDown"
        type="button"
        title="滚动到底部"
        class="absolute right-5 bottom-4 flex size-8 items-center justify-center rounded-full border border-border bg-background/95 shadow-md transition-colors hover:bg-accent"
        @click="scrollToBottom"
      >
        <ArrowDown class="size-4" />
      </button>
    </div>

    <!-- 底部输入区 -->
    <div class="shrink-0 border-t border-border/70 bg-background/95 px-4 pt-3 pb-4 backdrop-blur sm:px-6">
      <!-- 对话工具栏 -->
      <div v-if="mode === 'chat'" class="relative mx-auto w-full max-w-4xl">
        <div
          v-if="errorText"
          class="mb-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <span class="min-w-0 flex-1 whitespace-pre-wrap">{{ errorText }}</span>
          <button type="button" title="关闭" @click="errorText = ''">
            <X class="size-3.5" />
          </button>
        </div>

        <div
          class="rounded-xl border border-border/70 bg-background shadow-[0_18px_60px_-32px_rgba(0,0,0,0.45)] transition-all focus-within:border-primary/45 focus-within:ring-2 focus-within:ring-primary/10"
        >
          <div v-if="attachments.length" class="flex flex-wrap gap-2 border-b border-border/60 p-3">
            <div v-for="(item, index) in attachments" :key="index" class="group relative">
              <img :src="item.url" :alt="item.name" class="size-16 rounded-lg border border-border object-cover" />
              <button
                type="button"
                class="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
                :title="`移除 ${item.name}`"
                @click="removeAttachment(index)"
              >
                <X class="size-3" />
              </button>
            </div>
          </div>

          <AppTextarea
            v-model="input"
            :rows="2"
            class="!min-h-20 !resize-none !rounded-none !border-0 !bg-transparent !px-5 !py-4 !text-base !leading-7 !shadow-none focus-visible:!ring-0"
            placeholder="输入消息，Enter 发送，Shift+Enter 换行"
            :disabled="sending"
            @keydown="onComposerKeydown"
          />

          <div class="border-t border-border/60 bg-muted/20 px-3 py-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-1.5">
                <div class="flex items-center gap-1 rounded-lg border border-border/60 bg-background/70 p-1 shadow-xs">
                  <button
                    type="button"
                    title="附加图片"
                    class="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    @click="pickImages"
                  >
                    <ImagePlus class="size-4" />
                  </button>
                  <input
                    ref="fileInput"
                    type="file"
                    accept="image/*"
                    multiple
                    class="hidden"
                    @change="onFilesSelected"
                  />
                  <button
                    type="button"
                    title="联网搜索"
                    class="rounded-md p-1.5 transition-colors"
                    :class="
                      webSearch
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    "
                    @click="webSearch = !webSearch"
                  >
                    <Globe class="size-4" />
                  </button>
                  <button
                    ref="paramsTrigger"
                    type="button"
                    title="参数设置"
                    class="relative rounded-md p-1.5 transition-colors"
                    :class="
                      paramsOpen
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    "
                    @click.stop="paramsOpen = !paramsOpen"
                  >
                    <SlidersHorizontal class="size-4" />
                    <span
                      class="bg-primary text-primary-foreground absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] leading-none font-semibold"
                    >
                      {{ paramCount }}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="清空对话"
                    class="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                    :disabled="!messages.length"
                    @click="confirmClear = true"
                  >
                    <Trash2 class="size-4" />
                  </button>
                </div>

                <span
                  v-if="webSearch"
                  class="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary"
                >
                  联网已开启
                </span>
              </div>

              <div class="hidden min-w-0 items-center gap-2 md:flex">
                <div class="w-44 shrink-0">
                  <AppSelect v-model="model" :options="modelOptions" size="sm" placeholder="选择模型" />
                </div>
                <div v-if="groups.length" class="w-24 shrink-0">
                  <AppSelect v-model="group" :options="groups" size="sm" placeholder="分组" />
                </div>
                <AppButton v-if="sending" size="sm" variant="outline" title="停止生成" @click="stop">
                  <Square class="size-3.5 fill-current" />
                  <span class="hidden sm:inline">停止</span>
                </AppButton>
                <AppButton v-else size="sm" title="发送" :disabled="!canSend" @click="send">
                  <Send class="size-3.5" />
                  <span class="hidden sm:inline">发送</span>
                </AppButton>
              </div>

              <div class="md:hidden">
                <AppButton v-if="sending" size="sm" variant="outline" title="停止生成" @click="stop">
                  <Square class="size-3.5 fill-current" />
                </AppButton>
                <AppButton v-else size="sm" title="发送" :disabled="!canSend" @click="send">
                  <Send class="size-3.5" />
                </AppButton>
              </div>
            </div>

            <div class="mt-2 flex items-center gap-2 md:hidden">
              <div class="min-w-0 flex-1">
                <AppSelect v-model="model" :options="modelOptions" size="sm" placeholder="选择模型" />
              </div>
              <div v-if="groups.length" class="w-24 shrink-0">
                <AppSelect v-model="group" :options="groups" size="sm" placeholder="分组" />
              </div>
            </div>
          </div>
        </div>

        <p class="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
          内容由模型生成，请注意甄别；图片识别与联网搜索是否可用取决于当前模型渠道。
        </p>

        <!-- 参数设置弹层 -->
        <div
          v-if="paramsOpen"
          ref="paramsPanel"
          class="absolute right-0 bottom-full z-50 mb-3 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-background p-3 shadow-xl"
          @click.stop
        >
          <div class="space-y-1 px-1 pb-3">
            <p class="text-sm font-semibold">参数设置</p>
            <p class="text-[11px] leading-4 text-muted-foreground">参数随本次请求发送，仅对当前对话生效。</p>
          </div>
          <div class="space-y-3">
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">系统提示词</label>
              <AppTextarea
                v-model="systemPrompt"
                :rows="3"
                class="!min-h-20"
                placeholder="例如：你是一名严谨的助理"
              />
            </div>
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium text-muted-foreground">温度</label>
                <span class="font-mono text-xs text-muted-foreground">{{ temperature.toFixed(2) }}</span>
              </div>
              <input
                v-model.number="temperature"
                type="range"
                min="0"
                max="2"
                step="0.05"
                class="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-[var(--primary)]"
              />
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-muted-foreground">最大输出 tokens</label>
              <AppInput
                :model-value="String(maxTokens)"
                type="number"
                min="1"
                @update:model-value="maxTokens = Number($event) || 1024"
              />
            </div>
          </div>
          <div class="mt-3 flex justify-end border-t border-border/60 pt-3">
            <AppButton size="sm" variant="outline" @click="paramsOpen = false">完成</AppButton>
          </div>
        </div>
      </div>

      <!-- 语音识别工具栏 -->
      <div v-else-if="mode === 'asr'" class="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <div class="w-40 sm:w-52">
            <AppSelect v-model="model" :options="modelOptions" size="sm" placeholder="选择模型" />
          </div>
          <span class="text-[11px] text-muted-foreground">{{ activeModeLabel }}</span>
        </div>
        <div class="flex items-center gap-2">
          <AppButton size="sm" variant="ghost" :disabled="!asrResults.length" @click="clearAsrResults">
            清空
          </AppButton>
          <AppButton size="sm" :loading="asrBusy" :disabled="!asrFile" @click="transcribeAudio">
            开始转写
          </AppButton>
        </div>
      </div>

      <!-- 语音合成工具栏 -->
      <div v-else class="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <div class="w-40 sm:w-52">
            <AppSelect v-model="model" :options="modelOptions" size="sm" placeholder="选择模型" />
          </div>
          <span class="text-[11px] text-muted-foreground">{{ activeModeLabel }}</span>
        </div>
        <div class="flex items-center gap-2">
          <AppButton size="sm" variant="ghost" :disabled="!ttsResults.length" @click="clearTtsResults">
            清空
          </AppButton>
          <AppButton size="sm" :loading="ttsBusy" :disabled="!ttsInput.trim()" @click="synthesizeSpeech">
            生成语音
          </AppButton>
        </div>
      </div>
    </div>

    <!-- 清空确认 -->
    <Teleport to="body">
      <div
        v-if="confirmClear"
        class="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        @click.self="confirmClear = false"
      >
        <div class="card-surface w-full max-w-sm rounded-xl p-5 shadow-xl">
          <h3 class="text-base font-semibold">清空对话？</h3>
          <p class="mt-2 text-sm leading-relaxed text-muted-foreground">
            当前对话中的消息与图片将被移除，此操作不可撤销。
          </p>
          <div class="mt-5 flex justify-end gap-2">
            <AppButton size="sm" variant="ghost" @click="confirmClear = false">取消</AppButton>
            <AppButton size="sm" variant="destructive" @click="clearConversation">清空</AppButton>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
