<script setup lang="ts">
import { computed, useId } from 'vue'
import { span } from './quality'

const props = defineProps<{ progress: number }>()
// Twenty-four seconds of illustrative CPE traffic. Both directions share one scale.
const samples = [
  [
    51, 43, 32, 38, 77, 93, 80, 91, 74, 82, 65, 44, 67, 51, 48, 69, 42, 36, 49, 24, 32, 27, 48, 45,
    75, 62, 68, 43, 55, 81, 105, 97, 104, 78, 59, 82, 98, 123, 106, 96, 111, 135, 121, 128.6,
  ],
  [
    9, 12, 9, 11, 13, 20, 17, 22, 19, 24, 15, 11, 18, 19, 16, 9, 7, 11, 8, 6, 7, 16, 11, 11, 14, 10,
    12, 8, 19, 21, 18, 28, 22, 19, 24, 27, 23, 17, 18, 20, 28, 31, 26, 24.8,
  ],
]
const clip = useId()
const tracks = samples.map((series, i) => {
  const points = series.map((rate, index) => ({ x: index * 10 + 3, y: 34 - rate / 4.5 }))
  const slope = series.map((v, j) => {
    if (j === 0 || j === series.length - 1) return 0
    const a = v - series[j - 1]!,
      b = series[j + 1]! - v
    return a * b <= 0 ? 0 : -(2 * a * b) / (a + b) / 4.5
  })
  const path = points
    .map(({ x, y }, j) => {
      if (!j) return 'M' + x + ' ' + y
      const prev = points[j - 1]!
      return [
        'C',
        prev.x + 10 / 3,
        prev.y + slope[j - 1]! / 3,
        x - 10 / 3,
        y - slope[j]! / 3,
        x,
        y,
      ].join(' ')
    })
    .join(' ')
  return {
    series,
    path,
    points,
    slope,
    arrow: i ? '↑' : '↓',
    total: i ? '931.6' : '9.41',
    unit: i ? 'MB' : 'GB',
    label: i ? '总上传' : '总下载',
  }
})
const cursor = computed(() => 24 + 19 * span(props.progress, 0, 1))
const index = computed(() => Math.floor(cursor.value))
// Follow the same Hermite segments as the paths. Only the dot moves between samples.
const head = computed(() =>
  tracks.map(({ points, slope }) => {
    const j = index.value,
      k = Math.ceil(cursor.value),
      u = cursor.value - j
    const mix = u * u * (3 - 2 * u)
    return (
      points[j]!.y * (1 - mix) +
      points[k]!.y * mix +
      u * (1 - u) * ((1 - u) * slope[j]! - u * slope[k]!)
    )
  })
)
</script>
<template>
  <section class="android-card rs-rates" aria-label="实时速率">
    <header>
      <span v-for="t in tracks" :key="t.arrow"
        ><b>{{ t.arrow }} {{ t.series[index]!.toFixed(1) }}</b> Mbps</span
      >
      <div v-for="t in tracks" :key="t.label">
        <span>{{ t.label }}</span
        ><strong
          >{{ t.total }} <small>{{ t.unit }}</small></strong
        >
      </div>
    </header>
    <svg viewBox="0 0 246 37" aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <clipPath :id="clip"><rect width="243" height="37" /></clipPath>
      </defs>
      <path d="M0 18H246" stroke="currentColor" opacity=".15" stroke-dasharray="4 3" />
      <g v-for="t in tracks" :key="t.arrow" :clip-path="'url(#' + clip + ')'">
        <path
          :d="t.path"
          :transform="`translate(${(24 - cursor) * 10},0)`"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        />
      </g>
      <circle
        v-for="(t, i) in tracks"
        :key="t.label"
        cx="243"
        :cy="head[i]"
        r="2.2"
        :fill="i ? 'var(--rate-up)' : 'var(--rate-down)'"
      />
    </svg>
  </section>
</template>
