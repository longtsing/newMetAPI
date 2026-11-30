<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps({
  values: { type: Array as () => number[], default: () => [] },
  labels: { type: Array as () => string[], default: () => [] },
  height: { type: Number, default: 180 },
  color: { type: String, default: 'var(--chart-1)' },
  format: { type: Function as unknown as () => (value: number) => string, default: (v: number) => String(v) },
})

const W = 640
const H = 200
const PAD = { top: 16, right: 8, bottom: 22, left: 8 }

const series = computed(() => {
  const vals = props.values.length ? props.values : [0]
  return vals
})

const maxValue = computed(() => Math.max(...series.value, 1))
const minValue = computed(() => Math.min(...series.value, 0))

const points = computed(() => {
  const count = series.value.length
  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  return series.value.map((value, index) => {
    const x = PAD.left + (count === 1 ? innerW / 2 : (index * innerW) / (count - 1))
    const ratio = (value - minValue.value) / Math.max(maxValue.value - minValue.value, 1e-6)
    const y = PAD.top + innerH - ratio * innerH
    return { x, y, value }
  })
})

const linePath = computed(() => {
  const pts = points.value
  if (pts.length < 2) return ''
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
})

const areaPath = computed(() => {
  const pts = points.value
  if (pts.length < 2) return ''
  const bottom = H - PAD.bottom
  return `${linePath.value} L${pts[pts.length - 1]!.x.toFixed(1)},${bottom} L${pts[0]!.x.toFixed(1)},${bottom} Z`
})

const gridLines = computed(() => [0.25, 0.5, 0.75].map((ratio) => PAD.top + (H - PAD.top - PAD.bottom) * ratio))

const xLabels = computed(() => {
  const labels = props.labels
  if (!labels.length) return []
  const indexes = labels.length <= 4 ? labels.map((_, i) => i) : [0, Math.floor(labels.length / 2), labels.length - 1]
  return indexes.map((i) => ({ index: i, text: labels[i] ?? '' }))
})

const pathX = (index: number) => {
  const count = series.value.length
  const innerW = W - PAD.left - PAD.right
  return PAD.left + (count === 1 ? innerW / 2 : (index * innerW) / Math.max(count - 1, 1))
}

const peak = computed(() => {
  let best = 0
  series.value.forEach((v, i) => {
    if (v > series.value[best]!) best = i
  })
  return best
})
</script>

<template>
  <div class="w-full">
    <svg :viewBox="`0 0 ${W} ${H}`" :style="{ height: `${height}px` }" class="w-full" role="img">
      <defs>
        <linearGradient :id="`area-grad-${color.replace(/[^a-z0-9]/gi, '')}`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="color" stop-opacity="0.28" />
          <stop offset="100%" :stop-color="color" stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <line
        v-for="(y, index) in gridLines"
        :key="index"
        :x1="PAD.left"
        :x2="W - PAD.right"
        :y1="y"
        :y2="y"
        stroke="var(--border)"
        stroke-width="1"
      />

      <path
        v-if="areaPath"
        :d="areaPath"
        :fill="`url(#area-grad-${color.replace(/[^a-z0-9]/gi, '')})`"
      />
      <path v-if="linePath" :d="linePath" :stroke="color" stroke-width="2.5" fill="none" stroke-linecap="round" />

      <circle
        v-for="(point, index) in points"
        :key="index"
        :cx="point.x"
        :cy="point.y"
        r="3"
        :fill="color"
        fill-opacity="0"
        class="transition-all hover:fill-opacity-100"
      >
        <title>{{ labels[index] }}：{{ format(point.value) }}</title>
      </circle>

      <circle :cx="points[peak]?.x ?? 0" :cy="points[peak]?.y ?? 0" r="3.5" :fill="color" />

      <text
        v-for="item in xLabels"
        :key="item.index"
        :x="pathX(item.index)"
        :y="H - 6"
        :text-anchor="item.index === 0 ? 'start' : item.index === series.length - 1 ? 'end' : 'middle'"
        font-size="10"
        fill="var(--muted-foreground)"
      >
        {{ item.text }}
      </text>
    </svg>
  </div>
</template>
