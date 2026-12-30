import { computed, nextTick, ref } from 'vue'
import { downloads } from '@/content'
import { trackDownload } from '@/api'
import type { Download, DownloadState, Platform } from '@/types'
import { useAnalytics } from '@/composables/useAnalytics'
import { detectPlatform, platformAdviceMap } from '@/utils/platform'
import { formatBytes } from '@/utils/format'
import { canVerifyPackage, digestPattern, verifyPackage } from '@/utils/verifyPackage'

const failures = {
  unsupported: '当前浏览器无法校验分片安装包，请换用新版浏览器。',
  manifest: '安装包信息不完整，请刷新页面后重试。',
  transfer: '下载中断，重试将从头下载。',
  mismatch: 'SHA-256 校验失败，文件未保存。请重新下载。',
  verification: '无法完成校验，文件未保存。请重试或更换浏览器。',
  save: '校验通过，但无法开始保存。请检查浏览器下载设置。',
}

const downloadStates = ref<Record<string, DownloadState>>({})
// Jobs live across route changes, like their progress. Each retry gets a fresh signal.
const jobs = new Map<string, AbortController>()
const copiedChecksum = ref('')
const manualChecksum = ref('')
const detectedPlatform = ref<Platform>('unknown')
const selectedDownloadId = ref('')

function setDownloadState(fileId: string, nextState: DownloadState): void {
  downloadStates.value = {
    ...downloadStates.value,
    [fileId]: {
      ...(downloadStates.value[fileId] || { status: '' }),
      ...nextState,
    },
  }
}

function getDownloadState(fileId: string): DownloadState {
  return downloadStates.value[fileId] || { status: '' }
}

function readChunkBlob(
  url: string,
  expectedBytes: number,
  signal: AbortSignal,
  onProgress?: (event: { loaded: number; total: number }) => void
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('GET', url, true)
    request.responseType = 'blob'
    request.timeout = 180_000
    const cancel = () => {
      request.abort()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    request.onloadend = () => signal.removeEventListener('abort', cancel)
    request.onprogress = (event) => {
      if (signal.aborted) return
      onProgress?.({
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : 0,
      })
    }
    request.onload = () => {
      const file = request.response as Blob | null
      if (request.status !== 200 || !file || file.size !== expectedBytes) {
        reject(new Error('分片返回的内容不完整'))
        return
      }
      resolve(file)
    }
    request.onerror = () => reject(new Error('Network error'))
    request.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    request.ontimeout = () => reject(new Error('下载分片超时'))
    signal.addEventListener('abort', cancel, { once: true })
    request.send()
  })
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  try {
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 8000)
  }
}

export function useDownloads() {
  const { applyDownloadTrack, loadSummary } = useAnalytics()

  const platformAdvice = computed(() => platformAdviceMap[detectedPlatform.value])

  const recommendedDownload = computed(() => {
    const selected = downloads.find((download) => download.id === selectedDownloadId.value)
    if (selected) return selected
    return (
      downloads.find((download) => download.id === platformAdvice.value.primaryId) || downloads[0]
    )
  })

  const otherDownloads = computed(() =>
    downloads.filter((download) => download.id !== recommendedDownload.value.id)
  )

  function initDownloadRecommendation(): void {
    detectedPlatform.value = detectPlatform()
    if (!selectedDownloadId.value) selectedDownloadId.value = platformAdvice.value.primaryId
  }

  function selectDownload(downloadId: string): void {
    selectedDownloadId.value = downloadId
  }

  function isDownloadBusy(fileId: string): boolean {
    return ['downloading', 'verifying', 'saving'].includes(getDownloadState(fileId).status)
  }

  function cancelDownload(fileId: string): void {
    const job = jobs.get(fileId)
    if (!job) return
    jobs.delete(fileId)
    job.abort()
    setDownloadState(fileId, { status: 'cancelled', progress: 0, loadedBytes: 0 })
  }

  function downloadButtonText(download: Download): string {
    const state = getDownloadState(download.id)
    if (state.status === 'downloading') return '下载 ' + (state.progress || 0) + '%'
    if (state.status === 'verifying') return '校验 ' + (state.progress || 0) + '%'
    if (state.status === 'saving') return '正在保存'
    if (state.status === 'done') return '已开始保存'
    if (state.status === 'cancelled') return '重新下载'
    if (state.status === 'error') return '重试下载'
    return download.chunks?.length ? '下载并校验' : '下载'
  }

  function downloadStatusText(download: Download): string {
    const state = getDownloadState(download.id)
    if (state.status === 'downloading') {
      const chunk = state.chunkCount
        ? `分片 ${state.currentChunk || 1}/${state.chunkCount}`
        : '正在下载'
      const bytes =
        state.loadedBytes && state.totalBytes
          ? `，${formatBytes(state.loadedBytes)} / ${formatBytes(state.totalBytes)}`
          : ''
      return `${chunk}${bytes}`
    }
    if (state.status === 'verifying') return '正在校验完整安装包的 SHA-256。'
    if (state.status === 'saving') return '校验通过，正在交给浏览器保存。'
    if (state.status === 'cancelled') return '已取消，文件未保存。'
    if (state.status === 'done') return 'SHA-256 校验通过，请在浏览器中查看下载。'
    if (state.status === 'error') return failures[state.failure ?? 'transfer']
    return ''
  }

  async function handleDownload(fileId: string): Promise<void> {
    try {
      const result = await trackDownload(fileId)
      applyDownloadTrack(result)
      window.setTimeout(loadSummary, 1800)
    } catch {
      // A failed analytics request must not affect either download path.
    }
  }

  async function downloadChunkedFile(download: Download): Promise<void> {
    const { chunks, chunkBytes, checksum } = download
    if (isDownloadBusy(download.id)) return
    const fail = (failure: keyof typeof failures) =>
      setDownloadState(download.id, { status: 'error', failure, progress: 0 })
    if (
      !chunks?.length ||
      chunks.length !== chunkBytes?.length ||
      chunkBytes.some((bytes) => !Number.isSafeInteger(bytes) || bytes <= 0) ||
      !digestPattern.test(checksum)
    )
      return fail('manifest')
    if (!canVerifyPackage()) return fail('unsupported')

    const job = new AbortController()
    const { signal } = job
    jobs.set(download.id, job)
    const totalBytes = chunkBytes.reduce((sum, value) => sum + value, 0)
    let loadedBefore = 0
    setDownloadState(download.id, {
      status: 'downloading',
      progress: 0,
      failure: undefined,
      loadedBytes: 0,
      totalBytes,
      currentChunk: 1,
      chunkCount: chunks.length,
    })
    void handleDownload(download.id)

    try {
      const blobs: Blob[] = []
      for (const [index, path] of chunks.entries()) {
        const expectedBytes = chunkBytes[index]
        const blob = await readChunkBlob(path, expectedBytes, signal, ({ loaded }) => {
          const loadedBytes = loadedBefore + Math.min(loaded, expectedBytes)
          setDownloadState(download.id, {
            status: 'downloading',
            progress: Math.min(99, Math.round((loadedBytes / totalBytes) * 100)),
            loadedBytes,
            totalBytes,
            currentChunk: index + 1,
            chunkCount: chunks.length,
          })
        })

        if (signal.aborted) return
        blobs.push(blob)
        loadedBefore += blob.size
      }

      setDownloadState(download.id, {
        status: 'verifying',
        progress: 0,
        loadedBytes: loadedBefore,
        currentChunk: chunks.length,
      })
      const file = new Blob(blobs, { type: 'application/octet-stream' })
      blobs.length = 0
      const verified = await verifyPackage(file, checksum, signal, (progress) => {
        if (!signal.aborted) setDownloadState(download.id, { status: 'verifying', progress })
      })
      if (signal.aborted) return
      if (!verified) return fail('mismatch')

      setDownloadState(download.id, { status: 'saving', progress: 100 })
      await nextTick()
      if (signal.aborted) return
      jobs.delete(download.id)
      saveBlob(file, download.fileName)
      setDownloadState(download.id, { status: 'done', progress: 100 })
      const saved = getDownloadState(download.id)
      window.setTimeout(() => {
        if (getDownloadState(download.id) === saved) {
          setDownloadState(download.id, { status: '', progress: 0 })
        }
      }, 5000)
    } catch {
      if (signal.aborted) return
      const phase = getDownloadState(download.id).status
      fail(phase === 'verifying' ? 'verification' : phase === 'saving' ? 'save' : 'transfer')
    } finally {
      if (jobs.get(download.id) === job) jobs.delete(download.id)
    }
  }

  async function copyChecksum(download: Download): Promise<void> {
    try {
      await navigator.clipboard.writeText(download.checksum)
      manualChecksum.value = ''
      copiedChecksum.value = download.id
      window.setTimeout(() => {
        if (copiedChecksum.value === download.id) copiedChecksum.value = ''
      }, 1800)
    } catch {
      manualChecksum.value = download.id
      copiedChecksum.value = ''
    }
  }

  return {
    cancelDownload,
    copiedChecksum,
    manualChecksum,
    copyChecksum,
    detectedPlatform,
    downloadButtonText,
    downloadChunkedFile,
    downloadStatusText,
    getDownloadState,
    handleDownload,
    initDownloadRecommendation,
    isDownloadBusy,
    otherDownloads,
    platformAdvice,
    recommendedDownload,
    selectDownload,
  }
}
