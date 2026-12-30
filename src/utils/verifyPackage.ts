import { cancellable } from './cancellable'

export const digestPattern = /^[a-f0-9]{64}$/i

export function canVerifyPackage() {
  return (
    typeof Blob === 'function' &&
    typeof Blob.prototype.slice === 'function' &&
    (typeof Blob.prototype.arrayBuffer === 'function' || typeof FileReader === 'function')
  )
}

async function workerDigest(file: Blob, signal: AbortSignal, progress: (percent: number) => void) {
  const worker = new Worker(new URL('./packageDigest.worker.ts', import.meta.url), {
    type: 'module',
  })
  let timer: number | undefined
  let stopped = false
  const stop = () => {
    if (!stopped) worker.terminate()
    stopped = true
  }
  try {
    const result = new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error('Worker unavailable'))
      const resetTimeout = () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(fail, 30000)
      }
      worker.onerror = (event) => {
        event.preventDefault()
        fail()
      }
      worker.onmessageerror = fail
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (signal.aborted) return
        if (typeof data === 'number' && data > 0 && data < 100) {
          resetTimeout()
          progress(data)
        } else if (typeof data === 'string' && digestPattern.test(data)) resolve(data)
        else fail()
      }
      resetTimeout()
      worker.postMessage(file)
    })
    return await cancellable(signal, result, stop)
  } finally {
    window.clearTimeout(timer)
    worker.onmessage = worker.onmessageerror = worker.onerror = null
    stop()
  }
}

export async function verifyPackage(
  file: Blob,
  expected: string,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  let digest: string
  try {
    digest = await workerDigest(file, signal, progress)
  } catch (error) {
    if (signal.aborted) throw error
    // CSP, older WebViews or a failed worker load must never bypass verification.
    progress(0)
    const { packageDigest } = await cancellable(signal, import('./packageDigest'))
    digest = await packageDigest(file, progress, false, signal)
  }
  return digest === expected.toLowerCase()
}
