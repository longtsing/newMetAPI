<script setup lang="ts">
import { computed } from 'vue'

/**
 * 本地密码强度提示。后端规则（common/account_password.go）只要求 8-128 个
 * Unicode 字符，强度提示不参与拦截，仅作为改进建议。
 */
const props = defineProps<{
  value: string
  /** 编辑用户且密码为空时隐藏提示。 */
  quietWhenEmpty?: boolean
}>()

const MIN_LENGTH = 8
const MAX_LENGTH = 128
const RECOMMENDED_LENGTH = 15

const COMMON_PASSWORDS = 'password,passw0rd,qwerty,letmein,welcome,admin,iloveyou,monkey,dragon,abc123,111111,123123,123456'.split(',')
const COMMON_SUFFIX_PATTERN = /^[\p{N}\p{P}\p{S}\s]*$/u
const STRAIGHT_RUNS = [
  '0123456789',
  'abcdefghijklmnopqrstuvwxyz',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
]

function isGuessable(password: string): boolean {
  const lower = password.toLowerCase()
  if (
    COMMON_PASSWORDS.some(
      (common) =>
        lower.startsWith(common) && COMMON_SUFFIX_PATTERN.test(lower.slice(common.length))
    )
  ) {
    return true
  }
  const chars = [...lower]
  if (chars.length < 4) return false
  if (chars.every((char) => char === chars[0])) return true
  for (const run of STRAIGHT_RUNS) {
    const positions = chars.map((char) => run.indexOf(char))
    if (positions.includes(-1)) continue
    for (const step of [1, run.length - 1]) {
      if (
        positions.every(
          (position, index) =>
            index === 0 || position === (positions[index - 1] + step) % run.length
        )
      ) {
        return true
      }
    }
  }
  return false
}

const evaluation = computed(() => {
  const password = props.value ?? ''
  const characters = [...password]
  const count = characters.length
  let lengthState: 'empty' | 'too-short' | 'valid' | 'too-long' = 'valid'
  if (count === 0) lengthState = 'empty'
  else if (count < MIN_LENGTH) lengthState = 'too-short'
  else if (count > MAX_LENGTH) lengthState = 'too-long'
  const meetsRequirements = lengthState === 'valid'

  const variety = [
    /\p{Ll}/u.test(password),
    /\p{Lu}/u.test(password),
    /\p{N}/u.test(password),
    /[\p{P}\p{S}]/u.test(password),
  ].filter(Boolean).length
  const guessable = isGuessable(password)

  let score = 0
  if (count > 0) {
    if (!meetsRequirements || guessable) score = 1
    else if (count < 12) score = variety >= 2 ? 2 : 1
    else if (count < RECOMMENDED_LENGTH) score = variety >= 3 ? 3 : 2
    else score = count >= 20 || variety >= 2 ? 4 : 3
  }

  return { count, lengthState, meetsRequirements, guessable, score }
})

const visible = computed(() => !(props.quietWhenEmpty && !(props.value ?? '')))
const labels = ['', '弱', '一般', '良好', '强']
const barClass = computed(() => ['bg-muted', 'bg-destructive', 'bg-warning', 'bg-info', 'bg-success'][evaluation.value.score])
const labelClass = computed(() => ['text-muted-foreground', 'text-destructive', 'text-warning', 'text-info', 'text-success'][evaluation.value.score])
</script>

<template>
  <div v-if="visible" class="space-y-1" aria-live="polite">
    <div class="flex items-center gap-2">
      <div class="flex flex-1 gap-1">
        <span
          v-for="step in 4"
          :key="step"
          class="h-1 flex-1 rounded-full transition-colors"
          :class="step <= evaluation.score ? barClass : 'bg-muted'"
        />
      </div>
      <span class="text-[11px] font-medium" :class="labelClass">
        {{ labels[evaluation.score] }}
      </span>
    </div>
    <p v-if="evaluation.lengthState === 'too-short'" class="text-[11px] text-destructive">
      密码长度需为 {{ MIN_LENGTH }}–{{ MAX_LENGTH }} 个字符（当前 {{ evaluation.count }}）
    </p>
    <p v-else-if="evaluation.lengthState === 'too-long'" class="text-[11px] text-destructive">
      密码长度不能超过 {{ MAX_LENGTH }} 个字符（当前 {{ evaluation.count }}）
    </p>
    <p v-else-if="evaluation.guessable" class="text-[11px] text-warning">
      该密码过于常见或过于规律，建议更换
    </p>
    <p v-else class="text-[11px] text-muted-foreground">
      建议至少 {{ RECOMMENDED_LENGTH }} 位，混合大小写字母、数字与符号
    </p>
  </div>
</template>
