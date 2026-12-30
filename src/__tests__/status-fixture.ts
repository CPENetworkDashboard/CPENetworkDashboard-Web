import source from '../../edge/index.js?raw'
import type { StoredStatusSummary } from '@/utils/status'

// Run the real summary handler against a private in-memory KV, including its no-data path.
export function statusFixture(
  days: 30 | 90 = 30,
  ageMinutes: number | null = 0,
  failedId?: string
): Promise<StoredStatusSummary> {
  return statusBatch(days, ageMinutes === null ? [] : [{ ageMinutes, failedId }])
}

export async function statusBatch(
  days: 30 | 90,
  samples: { ageMinutes: number; failedId?: string }[],
  recoverPrefix = false
): Promise<StoredStatusSummary> {
  const store = new Map([['config', JSON.stringify({ CPE_STATUS_TOKEN: 'test-only' })]])
  const edge = new Function('EdgeKV', 'globalThis', source.replace('export default', 'return'))(
    class {
      get(key: string) {
        return store.get(key)
      }
      put(key: string, value: string) {
        store.set(key, value)
      }
    },
    {}
  )
  const origin = 'https://example.org/api/status/'
  if (samples.length) {
    const reports = samples.map(({ ageMinutes, failedId }) => ({
      at: new Date(Date.now() - ageMinutes * 60_000).toISOString(),
      services: ['website', 'health', 'releases', 'android', 'windows', 'macos'].map((id) => ({
        id,
        state: id === failedId ? 'unavailable' : 'operational',
        httpStatus: id === failedId ? 503 : 200,
        version: '3.7.1',
      })),
    }))
    const report = await edge.fetch(
      new Request(origin + 'ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-only' },
        body: JSON.stringify({ reports }),
      })
    )
    if (!report.ok) throw new Error('Fixture ingestion failed: ' + report.status)
    if (recoverPrefix) {
      // A complete ledger can survive loss of the raw detail array.
      const key = 'status_v1_store'
      const saved = store.get(key)!
      const boundary = '"history":['
      store.set(key, saved.slice(0, saved.indexOf(boundary) + boundary.length))
    }
  }
  const response = await edge.fetch(new Request(origin + 'summary?days=' + days))
  if (!response.ok) throw new Error('Fixture summary failed: ' + response.status)
  return response.json()
}
