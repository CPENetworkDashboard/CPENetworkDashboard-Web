import { packageDigest } from './packageDigest'

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const digest = await packageDigest(data, (percent) => self.postMessage(percent), true)
    self.postMessage(digest)
  } catch {
    self.postMessage(null)
  }
}
