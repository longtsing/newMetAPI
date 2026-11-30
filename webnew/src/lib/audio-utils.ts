export type LabMode = 'chat' | 'asr' | 'tts'

/** 实验场分类用的模型元数据（来自 /api/pricing）。 */
export interface LabModelMeta {
  supported_endpoint_types?: string[]
  tags?: string | string[]
  description?: string
  capabilities?: string[]
  input_modalities?: string[]
  output_modalities?: string[]
}

/** 能进行对话补全（即大语言模型 / 视觉大语言模型）的端点类型。 */
const CHAT_ENDPOINTS = ['openai', 'openai-response', 'anthropic', 'gemini']
/** 表明具备文本/视觉理解能力的 capabilitiy。 */
const LLM_CAPABILITIES = ['vision', 'reasoning', 'function_calling', 'tools', 'json_mode', 'system_prompt']

/**
 * 把模型归入实验场的三个模式：
 * - 大语言模型 / 视觉大语言模型 → chat
 * - 语音识别模型 → asr
 * - 语音合成模型 → tts
 *
 * 优先使用后端元数据（对话端点、能力、标签、描述），名称关键词作为兜底。
 */
export function classifyModel(name: string, meta?: LabModelMeta): LabMode {
  const value = name.toLowerCase()
  const endpoints = meta?.supported_endpoint_types ?? []
  const tagsRaw: string | string[] | undefined = meta?.tags
  const tags = (Array.isArray(tagsRaw) ? tagsRaw.join(' ') : tagsRaw ?? '').toLowerCase()
  const description = (meta?.description ?? '').toLowerCase()
  const capabilities = (meta?.capabilities ?? []).map((item) => item.toLowerCase())
  const modalities = [
    ...(meta?.input_modalities ?? []),
    ...(meta?.output_modalities ?? []),
  ].map((item) => item.toLowerCase())
  const text = `${value} ${tags} ${description}`

  // 1. 明确的语音识别信号
  if (/asr|whisper|speech[-_ ]?to[-_ ]?text|\bstt\b|transcrib|语音识别|转写/.test(text)) return 'asr'

  // 2. 明确的语音合成信号
  if (/\btts\b|text[-_ ]?to[-_ ]?speech|语音合成|speech[-_ ]?\d|voice|sound/.test(text)) return 'tts'

  // 3. 仅含音频模态（无文本）的模型：按名称细分 asr / tts
  if (modalities.includes('audio') && !modalities.includes('text')) {
    return /tts|speech|voice|synthesis/.test(value) ? 'tts' : 'asr'
  }

  // 4. 具备对话端点或文本/视觉能力 → 大语言模型 / 视觉大语言模型
  if (endpoints.some((item) => CHAT_ENDPOINTS.includes(item.toLowerCase()))) return 'chat'
  if (capabilities.some((item) => LLM_CAPABILITIES.includes(item))) return 'chat'
  if (modalities.includes('text') || modalities.includes('image')) return 'chat'

  // 5. 名称兜底：常见 LLM / VLM 家族
  if (/gpt|claude|gemini|llama|qwen|deepseek|glm|mistral|\bo[134]\b|sonnet|opus|haiku|minimax|\bvl\b|vision|chat|instruct/.test(value)) {
    return 'chat'
  }

  // 6. 弱音频信号归入语音合成；其余保守归为对话，避免误伤未知 LLM
  if (/audio|speech|voice|sound/.test(text)) return 'tts'
  return 'chat'
}

function writeString(view: DataView, offset: number, value: string) {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i))
  }
}

export function encodeWav(buffer: AudioBuffer): ArrayBuffer {
  const channelCount = Math.min(buffer.numberOfChannels, 2)
  const bytesPerSample = 2
  const blockAlign = channelCount * bytesPerSample
  const dataSize = buffer.length * blockAlign
  const arrayBuffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(arrayBuffer)

  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeString(view, 8, 'WAVE')
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channelCount, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeString(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  const channels = Array.from({ length: channelCount }, (_, index) => buffer.getChannelData(index))
  let offset = 44
  for (let i = 0; i < buffer.length; i += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channel]![i] ?? 0))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return arrayBuffer
}

export async function blobToWav(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer()
  const context = new AudioContext()
  try {
    const decoded = await context.decodeAudioData(arrayBuffer)
    return new Blob([encodeWav(decoded)], { type: 'audio/wav' })
  } finally {
    await context.close()
  }
}

export function hexToBytes(hex: string): ArrayBuffer {
  const clean = hex.trim()
  const buffer = new ArrayBuffer(Math.floor(clean.length / 2))
  const view = new DataView(buffer)
  for (let i = 0; i < view.byteLength; i += 1) {
    view.setUint8(i, Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16))
  }
  return buffer
}

export function formatDuration(seconds?: number): string {
  if (!Number.isFinite(seconds) || !seconds || seconds <= 0) return '—'
  if (seconds < 60) return `${seconds.toFixed(1)} 秒`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)
  return `${minutes} 分 ${rest.toString().padStart(2, '0')} 秒`
}
