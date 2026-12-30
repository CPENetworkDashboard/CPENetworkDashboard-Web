import StatusPage from '@/pages/StatusPage.vue'
import { statusBatch, statusFixture } from './status-fixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { useServiceStatus } from '@/composables/useServiceStatus'

let status: ReturnType<typeof useServiceStatus>
let wrapper: VueWrapper
const fetcher = vi.fn<typeof fetch>()
const renderError = vi.fn()
const reply = (data: unknown) => new Response(JSON.stringify(data))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-22T18:12:00Z'))
  fetcher.mockReset()
  renderError.mockReset()
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => {
  wrapper?.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  expect(renderError.mock.calls.map(([error]) => String(error))).toEqual([])
})
async function setup() {
  wrapper = mount(
    defineComponent({
      setup() {
        status = useServiceStatus()
        return () => null
      },
    })
  )
  await flushPromises()
}

describe('status refresh reliability', () => {
  it('treats an expired successful sample as unknown current state', async () => {
    fetcher.mockResolvedValueOnce(reply(await statusFixture(30, 20)))
    await setup()
    expect(status.stale.value).toBe(true)
    expect(status.state.value).toBe('unknown')
    expect(status.available.value).toBe(6)
  })
  it('rejects duplicate or incomplete service IDs instead of showing a false healthy state', async () => {
    const data = await statusFixture()
    data.latest!.services[1]!.id = 'website'
    fetcher.mockResolvedValueOnce(reply(data))
    await setup()
    expect(status.state.value).toBe('unknown')
    expect(status.error.value).toContain('数据格式')
  })
  it('waits a minute before retrying a failed refresh', async () => {
    fetcher.mockRejectedValue(new Error('offline'))
    await setup()
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(59_000)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    await flushPromises()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('keeps the successful period selected when another period cannot be loaded', async () => {
    fetcher
      .mockResolvedValueOnce(reply(await statusFixture(30)))
      .mockRejectedValueOnce(new Error('offline'))
    await setup()
    await status.setDays(90)
    expect(status.days.value).toBe(30)
    expect(status.summary.value?.windowDays).toBe(30)
    expect(status.error.value).toBe('')
    expect(status.rangeError.value).toContain('仍显示')
  })
  it('lets users return to the displayed period while a slower history request is still pending', async () => {
    let complete!: (response: Response) => void
    fetcher.mockResolvedValueOnce(reply(await statusFixture(30))).mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve
      })
    )
    await setup()
    const pending = status.setDays(90)
    const signal = fetcher.mock.calls[1]?.[1]?.signal
    expect(status.pendingDays.value).toBe(90)
    expect(status.days.value).toBe(30)

    await status.setDays(30)
    expect(signal?.aborted).toBe(true)
    expect(status.checking.value).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(2)
    complete(reply(await statusFixture(90)))
    await pending
    expect(status.summary.value?.windowDays).toBe(30)
    expect(status.pendingDays.value).toBeNull()

    fetcher.mockResolvedValueOnce(reply(await statusFixture(90)))
    await status.setDays(90)
    expect(status.summary.value?.windowDays).toBe(90)
    expect(status.days.value).toBe(90)
  })
})

async function renderPage(data: unknown) {
  fetcher.mockResolvedValueOnce(reply(data))
  wrapper = mount(StatusPage, { global: { config: { errorHandler: renderError } } })
  await flushPromises()
}
function expectUnknown() {
  expect(wrapper.get('.st-banner').attributes('data-state')).toBe('unknown')
  expect(wrapper.find('.st-count').exists()).toBe(false)
  expect(wrapper.findAll('.st-list > li[data-state="unknown"]')).toHaveLength(6)
}

describe('rendering the stored Edge history', () => {
  it('shows a genuine outage separately from a missed slot', async () => {
    await renderPage(await statusFixture(30, 5, 'android'))
    expect(wrapper.get('.st-banner').attributes('data-state')).toBe('partial')
    expect(wrapper.get('.st-count').text()).toContain('5/6')
    expect(wrapper.get('.st-list > li[data-state="unavailable"]').text()).toContain('Android')
    expect(wrapper.findAll('.st-days i[data-state="unavailable"]')).toHaveLength(1)
    expect(wrapper.findAll('.st-summary strong').map((node) => node.text())).toEqual([
      '0.00%',
      '50.00%',
    ])
  })

  it('shows the first-run timeline without inventing checks', async () => {
    await renderPage(await statusFixture(30, null))
    expectUnknown()
    expect(wrapper.get('.st-banner').text()).toContain('等待首次检查')
    expect(wrapper.findAll('.st-days i[data-state="unknown"]')).toHaveLength(180)
    expect(wrapper.findAll('.st-summary strong').map((node) => node.text())).toEqual(['—', '—'])
  })

  it.each([
    ['missing service map', { services: undefined }],
    ['missing service', { services: {} }],
    ['wrong date type', { date: 20261222 }],
    ['impossible date', { date: '2026-02-30' }],
    ['non-numeric coverage', { coverage: '100' }],
  ] as const)('rejects a day with %s before rendering', async (_, broken) => {
    const data = await statusFixture()
    Object.assign(data.daily[2]!, broken)
    await renderPage(data)
    expectUnknown()
    expect(wrapper.get('.st-banner').text()).toContain('数据格式')
    expect(wrapper.find('.st-days').exists()).toBe(false)
  })

  it.each(['100', -1, 100.01, null])('does not display invalid percentages: %s', async (value) => {
    const data = await statusFixture()
    Object.assign(data.totals, { availability: value })
    await renderPage(data)
    expectUnknown()
    expect(wrapper.get('.st-summary strong').text()).toBe('—')
  })

  it('retains the 30-day selection, details and history if the 90-day response is damaged', async () => {
    await renderPage(await statusFixture())
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    await wrapper.get('.st-days').trigger('keydown', { key: 'End' })
    const details = wrapper.get('.st-day-detail').text()
    const damaged = await statusFixture(90)
    damaged.services.android!.availability = -1
    fetcher.mockResolvedValueOnce(reply(damaged))
    const longer = wrapper.findAll('.st-periods button')[1]!
    await longer.trigger('click')
    await flushPromises()
    expect(longer.attributes('aria-pressed')).toBe('false')
    expectUnknown()
    expect(wrapper.get('.st-history-head').text()).toContain('仍显示')
    expect(wrapper.get('.st-day-detail').text()).toBe(details)
    expect(wrapper.findAll('.st-days i')).toHaveLength(180)
    fetcher.mockResolvedValueOnce(reply(await statusFixture(90)))
    await longer.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.st-days i')).toHaveLength(540)
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    expect(wrapper.get('.st-history-head').text()).not.toContain('仍显示')
  })

  it('keeps history but withholds current health until a retry succeeds', async () => {
    await renderPage(await statusFixture())
    const oldHistory = wrapper.get('.st-days').element
    const broken = await statusFixture()
    Object.assign(broken.daily[29]!.services.website!, { failed: undefined })
    fetcher.mockResolvedValueOnce(reply(broken))
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expectUnknown()
    expect(wrapper.get('.st-banner').text()).toContain('待确认')
    expect(wrapper.get('.st-days').element).toBe(oldHistory)
    expect(wrapper.get('.st-summary strong').text()).toBe('100.00%')
    let complete!: (response: Response) => void
    fetcher.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve
      })
    )
    await vi.advanceTimersByTimeAsync(60_000)
    expectUnknown()
    complete(reply(await statusFixture()))
    await flushPromises()
    expect(wrapper.get('.st-count').text()).toContain('6/6')
  })

  it('ignores a late malformed refresh after a successful period change', async () => {
    await renderPage(await statusFixture())
    let complete!: (response: Response) => void
    fetcher.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve
      })
    )
    await wrapper.get('.st-refresh').trigger('click')
    fetcher.mockResolvedValueOnce(reply(await statusFixture(90)))
    await wrapper.findAll('.st-periods button')[1]!.trigger('click')
    await flushPromises()
    expect(fetcher.mock.calls[1]?.[1]?.signal?.aborted).toBe(true)
    complete(reply({ ok: true }))
    await flushPromises()
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    expect(wrapper.findAll('.st-days i')).toHaveLength(540)
  })
})

describe('consistency with the Edge ledger', () => {
  const mixed = [{ ageMinutes: 10, failedId: 'android' }, { ageMinutes: 0 }]

  it('weights days by sample counts and checks all three decimal places before display', async () => {
    vi.setSystemTime(new Date('2026-12-22T16:12:00Z'))
    const data = await statusBatch(30, [{ ageMinutes: 15 }, ...mixed])
    expect(data.daily.slice(-2).map((day) => day.availableSamples)).toEqual([1, 1])
    expect(data.totals).toMatchObject({ samples: 3, availability: 66.667, coverage: 75 })
    await renderPage(data)
    expect(wrapper.get('.st-summary strong').text()).toBe('66.67%')
    data.totals.availability = 66.67
    fetcher.mockResolvedValueOnce(reply(data))
    await wrapper.get('.st-refresh').trigger('click')
    await flushPromises()
    expectUnknown()
    expect(wrapper.get('.st-summary strong').text()).toBe('66.67%')
  })

  it.each([
    'daily availability',
    'daily coverage',
    'service availability',
    'total availability',
    'total coverage',
    'available samples',
    'service rollup',
  ])('rejects inconsistent %s without discarding the valid window', async (field) => {
    const data = await statusBatch(30, mixed)
    await renderPage(data)
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    const day = data.daily[29]!
    const service = data.services.android!
    switch (field) {
      case 'daily availability':
        day.services.android!.availability = 100
        break
      case 'daily coverage':
        day.coverage = 66.667
        break
      case 'service availability':
        service.availability = 100
        break
      case 'total availability':
        data.totals.availability = 100
        break
      case 'total coverage':
        data.totals.coverage = 100
        break
      case 'available samples':
        day.availableSamples = 2
        data.totals.availability = 100
        break
      case 'service rollup':
        Object.assign(service, { available: 2, failed: 0, availability: 100 })
        break
    }
    fetcher.mockResolvedValueOnce(reply(data))
    await wrapper.get('.st-refresh').trigger('click')
    await flushPromises()
    expectUnknown()
    expect(wrapper.findAll('.st-summary strong').map((node) => node.text())).toEqual([
      '50.00%',
      '66.67%',
    ])
    expect(wrapper.get('.st-list').text()).toContain('可用率 50.00%')
  })

  it('uses recovered daily counts even when only the latest raw observation survives', async () => {
    const data = await statusBatch(90, [...mixed, { ageMinutes: 5 }], true)
    expect(data.history).toHaveLength(1)
    expect(data.totals).toMatchObject({ samples: 3, availability: 66.667 })
    expect(data.services.android!.availability).toBe(66.667)
    await renderPage(await statusFixture(30, null))
    fetcher.mockResolvedValueOnce(reply(data))
    await wrapper.findAll('.st-periods button')[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.st-summary strong').text()).toBe('66.67%')
    expect(wrapper.findAll('.st-days i')).toHaveLength(540)
  })

  it('accepts a report one minute early, including capped and zero-denominator coverage', async () => {
    vi.setSystemTime(new Date('2026-12-22T16:04:00Z'))
    const data = await statusBatch(30, [{ ageMinutes: 0 }, { ageMinutes: -1 }])
    expect(data.daily[29]).toMatchObject({ samples: 2, expected: 1, coverage: 100 })
    await renderPage(data)
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    const early = await statusFixture(30, -1)
    expect(early.totals).toMatchObject({ samples: 1, expected: 0, coverage: null })
    fetcher.mockResolvedValueOnce(reply(early))
    await wrapper.get('.st-refresh').trigger('click')
    await flushPromises()
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    expect(wrapper.findAll('.st-summary strong')[1]!.text()).toBe('—')
  })

  it('allows the latest report to cross Beijing midnight ahead of the daily window', async () => {
    vi.setSystemTime(new Date('2026-12-22T15:59:00Z'))
    const data = await statusFixture(30, -1)
    expect(data.daily[29]!.date).toBe('2026-12-22')
    expect(data.totals.samples).toBe(0)
    await renderPage(data)
    expect(wrapper.get('.st-count').text()).toContain('6/6')
    expect(wrapper.get('.st-summary strong').text()).toBe('—')
  })

  it('keeps valid history even if the client clock is a day ahead', async () => {
    const data = await statusBatch(30, mixed)
    vi.advanceTimersByTime(86400_000)
    await renderPage(data)
    expectUnknown()
    expect(wrapper.get('.st-banner').text()).toContain('最近没有新的检查结果')
    expect(wrapper.get('.st-summary strong').text()).toBe('50.00%')
  })
})
