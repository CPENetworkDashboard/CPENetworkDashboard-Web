<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const field = ref<HTMLElement>()
let observer: ResizeObserver | undefined

// Rasterize the two line families only on resize. The film clock moves the finished layers.
function draw() {
  if (!field.value) return
  const { clientWidth: width, clientHeight: height } = field.value
  if (!width || !height) return
  const scale = Math.min(window.devicePixelRatio || 1, 2, 3200 / width)
  const narrow = width < 680
  const lines = narrow ? 26 : 40
  field.value.querySelectorAll('canvas').forEach((canvas, layer) => {
    const context = canvas.getContext('2d')
    if (!context) return
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    // Draw at CSS pixel resolution: a stroke keeps its weight on both portrait and wide screens.
    context.scale(scale, scale)
    if (layer) context.transform(-1, 0, 0, 1, width, 0)
    const color = layer ? '#19b5b1' : '#397eff'
    const ink = context.createLinearGradient(0, 0, width, 0)
    ink.addColorStop(0, color + '00')
    ink.addColorStop(0.1, color)
    ink.addColorStop(0.48, layer ? '#74e4de' : '#8abaff')
    ink.addColorStop(0.9, color)
    ink.addColorStop(1, color + '00')
    context.strokeStyle = ink
    // Project a folded sheet of field lines. A bright rim turns toward the viewer
    // at each crest; the two families cross behind the screen, never over its text.
    const y = (v: number) => height * (0.5 + (v - 0.5) * (narrow ? 0.86 : 1))
    for (let i = 0; i < lines; i++) {
      const t = i / (lines - 1)
      const bend = t * t * (3 - 2 * t)
      const rim = i === 0 || i === lines - 1
      context.lineWidth = rim ? 1.45 : 0.85
      context.globalAlpha = rim ? 0.68 : 0.18 + 0.26 * Math.sin(t * Math.PI)
      context.beginPath()
      context.moveTo(0, y(0.43 + 0.22 * bend))
      context.bezierCurveTo(
        width * 0.14,
        y(1.16 - 0.38 * bend),
        width * (0.2 + 0.12 * t),
        y(0.98 - 0.53 * bend),
        width * 0.5,
        y(0.49 + 0.08 * bend)
      )
      context.bezierCurveTo(
        width * (0.68 + 0.08 * t),
        y(0.02 + 0.59 * bend),
        width * 0.84,
        y(-0.15 + 0.43 * bend),
        width,
        y(0.6 - 0.28 * bend)
      )
      context.stroke()
    }
  })
}

onMounted(() => {
  if (!field.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(draw)
  observer.observe(field.value)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div ref="field" class="hero-field" aria-hidden="true">
    <canvas></canvas>
    <canvas></canvas>
  </div>
</template>
