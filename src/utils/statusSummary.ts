import type { ServiceDefinition, StatusMetric, StoredStatusSummary } from './status'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

// Match statusMetricView and readStatusSummary, including the order of rounding.
function availability(available: number, checks: number) {
  return checks ? Number(((available / checks) * 100).toFixed(3)) : null
}

function coverage(samples: number, expected: number) {
  // A report can land in the next slot up to 60 seconds early.
  return expected ? Math.min(100, Number(((samples / expected) * 100).toFixed(2))) : null
}

function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 24) return false
  const ms = Date.parse(value)
  return Number.isFinite(ms) && new Date(ms).toISOString() === value
}

function metrics(
  value: unknown,
  samples: number,
  ids: string[],
  availableSamples: number
): value is Record<string, StatusMetric> {
  return (
    object(value) &&
    ids.every((id) => {
      const metric = value[id]
      return (
        object(metric) &&
        metric.checks === samples &&
        count(metric.failed) &&
        count(metric.available) &&
        metric.failed + metric.available === samples &&
        metric.available >= availableSamples &&
        metric.availability === availability(metric.available, samples)
      )
    })
  )
}

function observation(value: unknown, ids: string[]) {
  if (!object(value) || !timestamp(value.at) || !Array.isArray(value.services)) return false
  const missing = new Set(ids)
  for (const item of value.services) {
    if (
      !object(item) ||
      typeof item.id !== 'string' ||
      !missing.delete(item.id) ||
      (item.state !== 'operational' && item.state !== 'unavailable')
    )
      return false
  }
  return missing.size === 0
}

/** Validate the whole displayed window before replacing the last good snapshot. */
export function validStatusSummary(
  data: unknown,
  days: 30 | 90,
  definitions: ServiceDefinition[]
): data is StoredStatusSummary {
  if (
    !object(data) ||
    data.ok !== true ||
    data.source !== 'scheduled-monitor' ||
    data.windowDays !== days ||
    !Array.isArray(data.daily) ||
    data.daily.length !== days ||
    !Array.isArray(data.history) ||
    typeof data.stale !== 'boolean' ||
    (data.firstCheckedAt !== null && !timestamp(data.firstCheckedAt))
  )
    return false

  const ids = definitions.map(({ id }) => id)
  // Recovery may retain the daily ledger without all of the 24-hour raw observations.
  const available = Object.fromEntries(ids.map((id) => [id, 0]))
  let availableSamples = 0
  let samples = 0
  let expected = 0
  // The daily keys are Beijing calendar dates, even if the viewer is in another time zone.
  if (!timestamp(data.generatedAt)) return false
  const today = Date.parse(data.generatedAt) + 8 * 3600_000
  let date = today - (days - 1) * 86400_000
  for (const day of data.daily) {
    if (
      !object(day) ||
      day.date !== new Date(date).toISOString().slice(0, 10) ||
      !count(day.samples) ||
      !count(day.expected) ||
      !count(day.availableSamples) ||
      day.coverage !== coverage(day.samples, day.expected) ||
      !metrics(day.services, day.samples, ids, day.availableSamples)
    )
      return false
    date += 86400_000
    for (const id of ids) available[id] += day.services[id].available
    availableSamples += day.availableSamples
    samples += day.samples
    expected += day.expected
  }

  const totals = data.totals
  if (
    !object(totals) ||
    totals.samples !== samples ||
    totals.expected !== expected ||
    totals.checks !== samples * ids.length ||
    totals.availability !== availability(availableSamples, samples) ||
    totals.coverage !== coverage(samples, expected) ||
    !metrics(data.services, samples, ids, availableSamples)
  )
    return false

  for (const id of ids) if (data.services[id].available !== available[id]) return false

  if (data.latest === null)
    return (
      samples === 0 &&
      data.history.length === 0 &&
      data.lastCheckedAt === null &&
      data.firstCheckedAt === null
    )
  return (
    object(data.latest) &&
    data.firstCheckedAt !== null &&
    data.lastCheckedAt === data.latest.at &&
    observation(data.latest, ids) &&
    data.history.every((sample) => observation(sample, ids))
  )
}
