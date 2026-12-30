// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { packageDigest } from '@/utils/packageDigest'

describe('installer digest against native SHA-256', () => {
  it('releases the waiting job without waiting for an uncancellable read or starting another', async () => {
    const file = new Blob([new Uint8Array(131072)])
    const controller = new AbortController()
    const progress = vi.fn()
    let finish!: (data: ArrayBuffer) => void
    const read = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve
    })
    const slice = vi.spyOn(file, 'slice').mockImplementationOnce(() => {
      const part = new Blob()
      vi.spyOn(part, 'arrayBuffer').mockReturnValue(read)
      return part
    })
    const pending = packageDigest(file, progress, false, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    finish(new ArrayBuffer(65536))
    await Promise.resolve()
    expect(slice).toHaveBeenCalledOnce()
    expect(progress).not.toHaveBeenCalled()
  })
  it.each([false, true])(
    'handles block padding, slice boundaries and binary data (worker: %s)',
    async (worker) => {
      const step = worker ? 1024 * 1024 : 64 * 1024
      for (const size of [0, 1, 55, 56, 63, 64, 65, step - 1, step, step + 1, 2 * step + 56]) {
        const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 239 + 19) & 255)
        const reference = await crypto.subtle.digest('SHA-256', bytes)
        const expected = Array.from(new Uint8Array(reference), (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join('')
        const file = new Blob([bytes.subarray(0, 13), bytes.subarray(13)])
        const amounts: number[] = []
        expect(await packageDigest(file, (n) => amounts.push(n), worker), 'length ' + size).toBe(
          expected
        )
        if (size > step) expect(amounts.length).toBeGreaterThan(0)
      }
    }
  )
})
