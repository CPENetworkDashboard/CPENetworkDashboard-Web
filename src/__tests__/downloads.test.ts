import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDownloads } from '@/composables/useDownloads'
import { trackDownload } from '@/api'
import type { Download } from '@/types'

vi.mock('@/api', () => ({ trackDownload: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/composables/useAnalytics', () => ({
  useAnalytics: () => ({ applyDownloadTrack: vi.fn(), loadSummary: vi.fn() }),
}))

const requests: ChunkRequest[] = []
const save = vi.fn(() => 'blob:verified-test')
class ChunkRequest {
  status = 200
  response: Blob | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onprogress: ((event: { loaded: number }) => void) | null = null
  onloadend: (() => void) | null = null
  abort = vi.fn()
  ontimeout = null
  responseType = ''
  timeout = 0
  open = vi.fn()
  send = vi.fn()
  constructor() {
    requests.push(this)
  }
  complete(value: string) {
    this.response = new Blob([value])
    this.onload?.()
    this.onloadend?.()
  }
}
const item = (id: string): Download => ({
  id,
  platform: 'Android',
  version: 'test',
  title: 'test',
  fileName: 'test.apk',
  chunks: ['/first', '/second'],
  chunkBytes: [3, 3],
  size: '6 B',
  checksum: 'bef57ec7f53a6d40beb640a780a639c83bc29ac8a9816f1fc6c5c6dcd93c4721', // abcdef
  label: '',
  copy: '',
})
beforeEach(() => {
  vi.useFakeTimers()
  requests.length = 0
  save.mockClear()
  vi.stubGlobal('XMLHttpRequest', ChunkRequest)
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = save
      static revokeObjectURL = vi.fn()
    }
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('split package downloads', () => {
  it('terminates verification without starting a fallback or accepting a late digest', async () => {
    const api = useDownloads()
    const file = item('cancel-worker')
    const terminate = vi.fn()
    const read = vi.spyOn(Blob.prototype, 'arrayBuffer')
    let reply!: (event: { data: unknown }) => void
    vi.stubGlobal(
      'Worker',
      class {
        terminate = terminate
        onmessage!: typeof reply
        postMessage() {
          reply = this.onmessage
        }
      }
    )
    const old = api.downloadChunkedFile(file)
    requests[0]!.complete('abc')
    await Promise.resolve()
    requests[1]!.complete('def')
    await Promise.resolve()
    reply({ data: 42 })
    expect(api.getDownloadState(file.id)).toMatchObject({ status: 'verifying', progress: 42 })
    api.cancelDownload(file.id)
    expect(terminate).toHaveBeenCalledOnce()
    const retry = api.downloadChunkedFile(file)
    reply({ data: 90 })
    reply({ data: file.checksum })
    await old
    expect(api.getDownloadState(file.id)).toMatchObject({ status: 'downloading', progress: 0 })
    expect(vi.getTimerCount()).toBe(0)
    expect(read).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    api.cancelDownload(file.id)
    await retry
  })
  it('can cancel after the final response arrives but before verification starts', async () => {
    const api = useDownloads()
    const file = item('cancel-handoff')
    const pending = api.downloadChunkedFile(file)
    requests[0]!.complete('abc')
    await Promise.resolve()
    requests[1]!.complete('def')
    api.cancelDownload(file.id)
    await pending
    expect(api.getDownloadState(file.id).status).toBe('cancelled')
    expect(save).not.toHaveBeenCalled()
  })
  it('aborts only the active part, isolates other files and ignores late callbacks after retry', async () => {
    const api = useDownloads()
    const file = item('cancel-transfer')
    const old = api.downloadChunkedFile(file)
    requests[0]!.complete('abc')
    await Promise.resolve()
    const previous = requests[1]!
    const other = api.downloadChunkedFile(item('independent'))
    useDownloads().cancelDownload(file.id)
    expect(previous.abort).toHaveBeenCalledTimes(1)
    expect(requests[0]!.abort).not.toHaveBeenCalled()
    expect(requests[2]!.abort).not.toHaveBeenCalled()
    expect(api.getDownloadState(file.id).status).toBe('cancelled')
    const retry = api.downloadChunkedFile(file)
    previous.onprogress?.({ loaded: 3 })
    previous.complete('def')
    await old
    expect(api.getDownloadState(file.id)).toMatchObject({
      status: 'downloading',
      progress: 0,
      currentChunk: 1,
    })
    api.cancelDownload(file.id)
    await retry
    expect(requests[3]!.abort).toHaveBeenCalledOnce()
    expect(save).not.toHaveBeenCalled()
    requests[2]!.complete('abc')
    await Promise.resolve()
    requests[4]!.complete('def')
    await other
    api.cancelDownload('independent')
    expect(api.getDownloadState('independent').status).toBe('done')
    expect(save).toHaveBeenCalledOnce()
  })
  it('rejects a same-size substitution before creating a save URL', async () => {
    const api = useDownloads()
    const download = item('same-length')
    const pending = api.downloadChunkedFile(download)
    requests[0]!.complete('abc')
    await Promise.resolve()
    requests[1]!.complete('deX')
    await pending
    expect(save).not.toHaveBeenCalled()
    expect(api.getDownloadState(download.id).failure).toBe('mismatch')
    expect(api.downloadStatusText(download)).toContain('校验失败')
    expect(api.downloadButtonText(download)).toBe('重试下载')
    vi.mocked(trackDownload).mockRejectedValueOnce(new Error('offline'))
    const retry = api.downloadChunkedFile(download)
    requests[2]!.complete('abc')
    await Promise.resolve()
    requests[3]!.complete('def')
    await retry
    expect(save).toHaveBeenCalledTimes(1)
    expect(api.getDownloadState(download.id).status).toBe('done')
    expect(api.getDownloadState(download.id).failure).toBeUndefined()
  })
  it('does not download when the expected digest is missing', async () => {
    const api = useDownloads()
    const download = { ...item('no-checksum'), checksum: '' }
    await api.downloadChunkedFile(download)
    expect(requests).toHaveLength(0)
    expect(api.getDownloadState(download.id).failure).toBe('manifest')
    expect(save).not.toHaveBeenCalled()
  })
  it('does not save if the merged blob cannot be read', async () => {
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockRejectedValueOnce(new Error('read failed'))
    const api = useDownloads()
    const download = item('verification-error')
    const pending = api.downloadChunkedFile(download)
    requests[0]!.complete('abc')
    await Promise.resolve()
    requests[1]!.complete('def')
    await pending
    expect(save).not.toHaveBeenCalled()
    expect(api.getDownloadState(download.id).failure).toBe('verification')
  })
  it('starts immediately even when analytics does not respond, and ignores double clicks', async () => {
    const api = useDownloads()
    const download = item('pending-analytics')
    const pending = api.downloadChunkedFile(download)
    expect(requests).toHaveLength(1)
    await api.downloadChunkedFile(download)
    expect(requests).toHaveLength(1)
    requests[0]!.complete('bad size')
    await pending
  })
  it('rejects a truncated or HTML fallback part instead of saving a corrupt installer', async () => {
    const api = useDownloads()
    const download = item('truncated-part')
    const pending = api.downloadChunkedFile(download)
    requests[0]!.complete('<html>not a binary</html>')
    await pending
    expect(api.getDownloadState(download.id).status).toBe('error')
    expect(save).not.toHaveBeenCalled()
  })
  it('combines only complete parts into the expected installer size', async () => {
    const api = useDownloads()
    const download = item('complete-parts')
    const pending = api.downloadChunkedFile(download)
    requests[0]!.complete('abc')
    await Promise.resolve()
    expect(requests).toHaveLength(2)
    requests[1]!.complete('def')
    await pending
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ size: 6 }))
    expect(api.getDownloadState(download.id).status).toBe('done')
  })
})
