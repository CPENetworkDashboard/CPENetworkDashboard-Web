<script setup lang="ts">
import { computed } from 'vue'
import type { DownloadState } from '@/types'

const props = defineProps<{
  state: DownloadState
  text: string
  compact?: boolean
}>()
const fraction = computed(() => Math.min(100, Math.max(0, props.state.progress ?? 0)) / 100)
const progressLabel = computed(() =>
  props.state.status === 'verifying'
    ? '安装包校验进度'
    : props.state.status === 'downloading'
      ? '安装包下载进度'
      : undefined
)
</script>

<template>
  <div
    v-if="state.status"
    :class="[compact ? 'row-progress' : 'download-progress', `state-${state.status}`]"
  >
    <div
      v-if="state.status !== 'cancelled'"
      class="download-track"
      :style="{ '--transfer-progress': fraction }"
      :role="progressLabel ? 'progressbar' : undefined"
      :aria-label="progressLabel"
      :aria-valuenow="progressLabel ? Math.round(fraction * 100) : undefined"
    >
      <span aria-hidden="true"></span>
    </div>
    <component
      :is="compact ? 'small' : 'p'"
      :role="state.status === 'downloading' ? undefined : 'status'"
    >
      {{ text }}
    </component>
  </div>
</template>
