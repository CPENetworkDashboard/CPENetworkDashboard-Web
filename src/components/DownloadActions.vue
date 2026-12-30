<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import DownloadProgress from '@/components/DownloadProgress.vue'
import type { Download, DownloadState } from '@/types'

const props = defineProps<{
  download: Download
  buttonText: string
  copied: boolean
  busy: boolean
  state: DownloadState
  progressText: string
  compact?: boolean
  meta?: string
}>()

const emit = defineEmits<{
  cancel: [fileId: string]
  direct: [fileId: string]
  chunked: [download: Download]
  checksum: [download: Download]
}>()
const primary = ref<HTMLButtonElement>()
const cancelText = computed(() => {
  if (props.state.status === 'downloading') return '取消下载'
  if (props.state.status === 'verifying') return '取消校验'
  return ''
})
async function cancel() {
  emit('cancel', props.download.id)
  await nextTick()
  primary.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div :class="compact ? 'download-row-actions' : 'download-actions'">
    <small v-if="compact">{{ meta || download.size }}</small>
    <a
      v-if="!download.chunks"
      :class="compact ? undefined : 'action primary'"
      :href="download.href"
      :download="download.fileName"
      @click="emit('direct', download.id)"
    >
      {{ compact ? '下载' : buttonText }}
    </a>
    <button
      v-else
      ref="primary"
      type="button"
      :class="compact ? undefined : 'action primary'"
      :disabled="busy"
      @click="emit('chunked', download)"
    >
      {{ buttonText }}
    </button>
    <button
      v-if="cancelText"
      type="button"
      :class="compact ? undefined : 'action secondary'"
      :aria-label="cancelText + '：' + download.title"
      @click="cancel"
    >
      {{ cancelText }}
    </button>
    <button
      v-else
      type="button"
      :class="compact ? undefined : 'action secondary'"
      @click="emit('checksum', download)"
    >
      {{ copied ? (compact ? '已复制' : '已复制校验值') : compact ? 'SHA-256' : '复制校验值' }}
    </button>
    <DownloadProgress :state="state" :text="progressText" :compact="compact" />
  </div>
</template>
