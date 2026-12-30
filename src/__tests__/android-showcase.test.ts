import { mount, flushPromises, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routeLocationKey } from 'vue-router'
import AndroidShowcase from '@/components/AndroidShowcase.vue'
import ProductExplorer from '@/components/ProductExplorer.vue'
import { chapters, linkedScene } from '@/components/story/film'
import { beats, sceneDuration } from '@/components/story/tour'

let view: VueWrapper | undefined
let clock = 0
let serial = 0
let frames: Map<number, FrameRequestCallback>
let observed: Set<Element>
let emitEntries: IntersectionObserverCallback
let prefersReducedMotion = false
let compactViewport = false
let changePreference: () => void
let changeViewport: () => void
const disconnect = vi.fn()

beforeEach(() => {
  clock = 0
  frames = new Map()
  observed = new Set()
  prefersReducedMotion = false
  compactViewport = false
  disconnect.mockClear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('prefers-reduced-motion') ? prefersReducedMotion : compactViewport
    },
    addEventListener(_event: string, cb: () => void) {
      if (query.includes('prefers-reduced-motion')) changePreference = cb
      else changeViewport = cb
    },
    removeEventListener() {},
  }))
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++serial, cb)
    return serial
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback) {
        emitEntries = cb
      }
      observe(target: Element) {
        observed.add(target)
      }
      disconnect() {
        observed.clear()
        disconnect()
      }
    }
  )
})

afterEach(() => {
  view?.unmount()
  view = undefined
  vi.unstubAllGlobals()
})

function render(home = false) {
  view = mount(AndroidShowcase, {
    props: { home },
    global: {
      stubs: { RouterLink: RouterLinkStub },
      provide: { [routeLocationKey]: { hash: '', query: {} } },
    },
  })
  return view
}

function rect(top: number, height: number) {
  return { top, height, bottom: top + height } as DOMRect
}

function motionSurface(preview: Element) {
  return preview.querySelector<HTMLElement>('[data-motion-surface]')!
}

function visibility(
  target: Element,
  ratio: number,
  bounds = () => rect(innerHeight - 400 * ratio, 400)
) {
  const isPreview = target.matches('[data-preview]')
  const surface = isPreview ? motionSurface(target) : target
  expect(observed.has(surface)).toBe(true)
  // jsdom has no layout; supply the preview's current screen position.
  if (isPreview) vi.spyOn(surface, 'getBoundingClientRect').mockImplementation(bounds)
  emitEntries(
    [
      {
        target: surface,
        isIntersecting: ratio > 0,
        intersectionRatio: ratio,
      } as IntersectionObserverEntry,
    ],
    {} as IntersectionObserver
  )
}

async function tick(count = 1) {
  for (let i = 0; i < count; i++) {
    const pending = [...frames.values()]
    frames.clear()
    clock += 40
    for (const frame of pending) frame(clock)
  }
  await flushPromises()
}

function getStyle(node: Element, variable: string) {
  return Number((node as HTMLElement).style.getPropertyValue(variable))
}

// Include the initial frame, which only records the clock origin.
const openingFrames = (fraction: number) =>
  1 + Math.ceil((sceneDuration('connect') * fraction) / 40)

const ticks = (scene: Parameters<typeof sceneDuration>[0], fraction = 1) =>
  Math.ceil((sceneDuration(scene) * fraction) / 40)

describe('product presentation', () => {
  it('reveals hotspots in scan order, pauses offscreen and discards the old band before resuming', async () => {
    const wifi = render(true).get('[data-preview=wifi]')
    const results = (field = 'b') =>
      wifi.findAll(`.sp-hotspots li:not([aria-hidden=true]) ${field}`).map((row) => row.text())
    expect(results()).toEqual([])
    visibility(wifi.element, 1)
    await tick(ticks('wifi', 0.16))
    expect(results()).toEqual(['CMCC-A8F2'])
    visibility(wifi.element, 0)
    await tick(42)
    expect(results()).toEqual(['CMCC-A8F2'])
    expect(frames.size).toBe(0)
    visibility(wifi.element, 1)
    await tick(ticks('wifi', 0.32))
    expect(results()).toEqual(['CMCC-A8F2', 'ChinaNet-7K', 'TP-LINK_3B'])
    expect(results('.ap-width')).toEqual(['20 MHz', '20 MHz', '20 MHz'])
    await tick(ticks('wifi', 0.05))
    expect(wifi.get('.sp-bands [aria-current=step]').text()).toBe('5 GHz')
    expect(results()).toEqual([])
    await tick(ticks('wifi', 0.55))
    expect(results()).toEqual(['HUAWEI-H168', 'ChinaNet-7K', 'CMCC-5G-A8F2'])
    expect(results('.ap-width')).toEqual(['80 MHz', '80 MHz', '80 MHz'])
    expect(wifi.get('.sp-hotspots header span').text()).toBe('3 个热点')
    expect(wifi.attributes('data-held')).toBe('true')
    expect(frames.size).toBe(0)
  })

  it('hands off to the next visible example without a scroll and holds both results', async () => {
    compactViewport = true
    const home = render(true)
    const neighbors = home.get('[data-preview=neighbors]')
    const lock = home.get('[data-preview=lock]')
    visibility(neighbors.element, 1, () => rect(80, 330))
    visibility(lock.element, 0.55, () => rect(510, 450))
    await tick(ticks('neighbors') + 7)
    expect(neighbors.attributes('data-held')).toBe('true')
    expect(neighbors.get('.comparison-result').text()).toMatch(/PCI 42.*5 dB/)
    expect(neighbors.get('li[data-current=true] b').text()).toBe('42')
    expect(lock.get('.lock-caption').text()).not.toContain('设备回读：')
    expect(lock.get('.debug-home').text()).toContain('网络设置')
    expect(lock.get('.android-dock [data-current=true]').text()).toBe('调试')
    await tick(Math.round((sceneDuration('lock') * 0.75) / 40))
    expect(lock.find('.android-dock').exists()).toBe(false)
    expect(lock.get('.android-detail-bar').text()).toContain('锁频段')
    expect(lock.findAll('.rs-band-grid [data-selected=true]').map((b) => b.text())).toEqual([
      'B8·P',
      'N28·P',
      'N41·S',
    ])
    expect(lock.get('.lock-caption').text()).toContain('正在回读')
    await tick(ticks('lock', 0.3))
    expect(lock.get('.lock-caption').text()).toContain('设备回读：N28·P / N41·S')
    expect(lock.attributes('data-held')).toBe('true')
    expect(frames.size).toBe(0)
  })

  it('keeps the Android opening and the later features in page order without demo controls', () => {
    const page = render(true)
    expect(
      page.findAll('.showcase-preview').map((preview) => preview.attributes('data-preview'))
    ).toEqual(['connect', 'neighbors', 'lock', 'speed', 'wifi', 'desktop-connect'])
    expect(page.findAll('.hero-panel').map((panel) => panel.attributes('data-panel'))).toEqual([
      'cell',
      'radio',
    ])
    expect(page.get('.android-dock').text()).toBe('连接调试测试设置')
    const connection = page.get('.showcase-hero .android-screen')
    expect(connection.get('.rs-overview').text()).toMatch(/中国移动.*5G SA.*已连接/)
    expect(connection.get('.rs-rates').text()).toMatch(/总下载.*总上传/)
    expect(connection.findAll('.android-card-heading h3').map((h) => h.text())).toEqual([
      '连接小区',
      '射频质量',
      '当前功率',
      '蜂窝参数',
      '设备信息',
    ])
    expect(connection.findAll('.rs-ca-table th')).toHaveLength(8)
    expect(
      page.find('.showcase-preview button, .showcase-preview input, .showcase-preview a').exists()
    ).toBe(false)
  })

  it('plays the visible take once, pauses away from it and holds the completed frame on return', async () => {
    const page = render()
    const opening = page.get('[data-preview=connect]')
    const speed = page.get('[data-preview=speed]')
    expect(opening.get('.rs-cell').attributes('data-carrier')).toBe('NR PCC')
    expect(opening.get('.hero-cell').text()).toContain('N41')
    expect(opening.get('.hero-rf').text()).toContain('-75')
    visibility(opening.element, 0.9)
    await tick(openingFrames(beats.carrierMenu + 0.05))
    expect(opening.attributes('data-held')).toBe('false')
    expect(speed.attributes('data-held')).toBe('false')
    expect(opening.get('.guide-current strong').text()).toBe('小区详情')
    expect(opening.get('.rs-detail').text()).toMatch(/NR SCC1.*N79.*723360.*设为当前展示/)
    expect(opening.get('.rs-cell').attributes('data-carrier')).toBe('NR PCC')
    visibility(opening.element, 0)
    await tick()
    const paused = opening.html()
    await tick(80)
    expect(opening.html()).toBe(paused)
    expect(frames.size).toBe(0)

    visibility(opening.element, 1)
    await tick(ticks('connect', 0.56))
    expect(opening.attributes('data-held')).toBe('true')
    expect(opening.get('.rs-cell').attributes('data-carrier')).toBe('NR SCC1')
    expect(opening.get('.hero-cell').text()).toContain('723360')
    expect(opening.get('.hero-cell').text()).toContain('辅载波')
    expect(opening.get('.hero-rf').text()).toContain('-87')
    expect(opening.get('.rs-ca-table [data-current=true]').text()).toContain('723360')
    expect(opening.get('.guide-current').text()).toContain('N79')
    const completed = opening.html()
    visibility(opening.element, 0)
    visibility(opening.element, 1)
    await tick(80)
    expect(opening.html()).toBe(completed)

    visibility(opening.element, 0)
    visibility(speed.element, 0.12)
    await tick(80)
    expect(speed.attributes('data-held')).toBe('false')
    visibility(speed.element, 0.8)
    await tick(ticks('speed') + 5)
    expect(speed.get('.pm-speed-card.down .pm-speed-headline strong').text()).toBe('508')
    expect(speed.get('.pm-speed-card.up .pm-speed-headline strong').text()).toBe('84.2')
    expect(speed.attributes('data-held')).toBe('true')
    expect(frames.size).toBe(0)
  })

  it('draws the shell before the radio cards and leaves the original cards in the held frame', async () => {
    const opening = render(true).get('[data-preview=connect]')
    const assembly = opening.get('.hero-assembly').element
    const cell = opening.get('.hero-device .rs-cell').element
    const rf = opening.get('.hero-device .rs-rf').element
    expect(cell.querySelector('.film-trace-draw')).not.toBeNull()
    expect(rf.querySelector('.film-trace-draw')).not.toBeNull()

    visibility(opening.element, 1)
    await tick(5)
    const shell = getStyle(assembly, '--shell-trace')
    expect(shell).toBeGreaterThan(0)
    expect(getStyle(assembly, '--cell-trace')).toBe(0)

    await tick(10)
    expect(getStyle(assembly, '--shell-trace')).toBeGreaterThan(shell)
    expect(getStyle(assembly, '--cell-trace')).toBeGreaterThan(getStyle(assembly, '--rf-trace'))
    expect(getStyle(assembly, '--rf-trace')).toBeGreaterThan(0)
    expect(opening.get('.hero-cell').text()).toContain('N41')

    await tick(openingFrames(1) - 15 + 1)
    expect(opening.attributes('data-held')).toBe('true')
    expect(getStyle(assembly, '--shell-ink')).toBe(0)
    expect(getStyle(assembly, '--cell-ink')).toBe(0)
    expect(getStyle(assembly, '--rf-ink')).toBe(0)
    expect(opening.get('.hero-device .rs-cell').element).toBe(cell)
    expect(opening.get('.hero-device .rs-rf').element).toBe(rf)
    expect(cell.textContent).toContain('N79')
    expect(rf.textContent).toContain('-87')
  })

  it('shows one representation per scene on compact screens and preserves a finished take on resize', async () => {
    compactViewport = true
    const page = render(true)
    const opening = page.get('[data-preview=connect]')
    const phone = opening.get('.android-handset').element
    expect(page.attributes('data-compact')).toBe('true')
    expect(page.findAll('.showcase-actions a')).toHaveLength(1)
    expect(opening.find('.hero-panels, .hero-wires').exists()).toBe(false)
    expect(page.get('[data-preview=lock]').find('.showcase-detail-panels').exists()).toBe(false)
    expect(page.get('[data-preview=speed]').find('.android-handset').exists()).toBe(false)

    visibility(opening.element, 1)
    await tick(openingFrames(beats.carrierMenu + 0.05))
    expect(opening.get('.rs-detail').text()).toContain('设为当前展示')
    expect(opening.get('.rs-rf').text()).toContain('-75')
    expect(opening.get('.guide-current').text()).toContain('不改变设备驻网')
    await tick(ticks('connect', 0.55))
    expect(opening.get('.guide-current').text()).toContain('N79 · RSRP -87 dBm · SINR 21 dB')
    expect(page.find('.reel-power').exists()).toBe(false)
    expect(opening.attributes('data-held')).toBe('true')
    expect(opening.get('.rs-cell').attributes('data-carrier')).toBe('NR SCC1')

    compactViewport = false
    changeViewport()
    await tick(2)
    expect(page.attributes('data-compact')).toBe('false')
    expect(opening.get('.android-handset').element).toBe(phone)
    expect(opening.get('.hero-cell').text()).toContain('N79')
    expect(page.find('.reel-power').exists()).toBe(true)
    expect(opening.attributes('data-held')).toBe('true')
  })

  it('follows native scroll in both directions without replacing or pinning the chapters', async () => {
    const page = render()
    const hero = page.get('.showcase-hero').element
    const artwork = page.get('.showcase-hero-art').element
    const neighbor = page.get('[data-preview=neighbors]').element
    const neighborArt = motionSurface(neighbor)
    let heroTop = 0
    let neighborTop = innerHeight * 0.94
    vi.spyOn(hero, 'getBoundingClientRect').mockImplementation(() => rect(heroTop, 640))
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    try {
      visibility(hero, 0.6)
      visibility(neighbor, 0.1, () => rect(neighborTop, 350))
      await tick()
      expect(getStyle(artwork, '--camera-travel')).toBe(0)
      expect(getStyle(neighborArt, '--arrival')).toBeGreaterThan(0.7)

      heroTop = -320
      neighborTop = innerHeight * 0.3
      window.dispatchEvent(new Event('scroll'))
      await tick()
      expect(getStyle(artwork, '--camera-travel')).toBeGreaterThan(0.4)
      expect(getStyle(neighborArt, '--arrival')).toBe(0)
      expect(page.get('[data-preview=neighbors]').element).toBe(neighbor)

      heroTop = 0
      neighborTop = innerHeight * 0.94
      window.dispatchEvent(new Event('scroll'))
      await tick()
      expect(getStyle(artwork, '--camera-travel')).toBe(0)
      expect(scrollTo).not.toHaveBeenCalled()
      expect(frames.size).toBe(0)
    } finally {
      scrollTo.mockRestore()
    }
  })

  it('waits for the artwork to enter the usable mobile viewport before playing', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 80 })
    vi.stubGlobal('visualViewport', viewport)
    const speed = render().get('[data-preview=speed]')
    let artTop = 465
    visibility(speed.element, 0.6, () => rect(artTop, 590))
    await tick(88)
    expect(speed.get('.guide-current strong').text()).toBe('下载速率')
    expect(speed.attributes('data-held')).toBe('false')
    expect(frames.size).toBe(0)

    artTop = 190
    viewport.dispatchEvent(new Event('scroll'))
    await tick(ticks('speed') + 6)
    expect(speed.get('.guide-current strong').text()).toBe('下载与上传曲线')
    expect(speed.attributes('data-held')).toBe('true')
    expect(frames.size).toBe(0)
  })

  it('leaves a briefly glimpsed chapter at the opening and plays it when the visitor stops', async () => {
    const lock = render().get('[data-preview=lock]')
    const cue = () => lock.get('.guide-current strong')
    visibility(lock.element, 0.95)
    await tick(3)
    visibility(lock.element, 0)
    await tick(40)
    expect(lock.attributes('data-focus')).toBeUndefined()
    expect(cue().text()).toBe('网络设置')
    expect(frames.size).toBe(0)

    visibility(lock.element, 0.95)
    await tick(ticks('lock', 0.35))
    expect(cue().text()).toBe('频段角色')
    await tick(ticks('lock', 0.7))
    expect(lock.attributes('data-held')).toBe('true')
    expect(cue().text()).toBe('华为设备 · 锁频段示例')
  })

  it('draws only recorded Ping samples, including after a complete take', async () => {
    const ping = mount(ProductExplorer, { props: { scene: 'desktop-test', progress: 0 } })
    try {
      const width = () => Number(ping.get('.reel-chart defs rect').attributes('width'))
      const count = () => ping.findAll('.reel-chart-point').length
      expect(width()).toBe(0)
      expect(count()).toBe(0)
      expect(ping.get('.reel-result-tiles').text()).toContain('0/0')

      await ping.setProps({ progress: beats.pingFirst })
      expect(count()).toBe(1)
      expect(ping.get('.reel-result-tiles').text()).toContain('30.0 ms')
      expect(width()).toBe(10)

      await ping.setProps({ progress: 0.245 })
      expect(count()).toBe(2)
      expect(width()).toBeGreaterThan(10)
      expect(width()).toBeLessThan(63)
      expect(ping.get('.reel-result-tiles').text()).toContain('21.4 ms')

      await ping.setProps({ progress: 1 })
      expect(count()).toBe(10)
      expect(width()).toBe(487)
      expect(ping.get('.reel-result-tiles').text()).toContain('10/10')
    } finally {
      ping.unmount()
    }
  })

  it('shows the native mobile test modal and the settings workbench before opening appearance', async () => {
    compactViewport = true
    const page = render()
    const speed = page.get('[data-preview=speed]')
    expect(speed.get('.android-screen').text()).toContain('悬浮速率窗')
    expect(speed.find('.android-dock').exists()).toBe(false)
    const settings = page.get('[data-preview=settings]')
    expect(settings.get('.settings-workbench').text()).toContain('个性化与扩展')
    expect(settings.get('.android-dock [data-current=true]').text()).toBe('设置')
    visibility(settings.element, 1)
    await tick(ticks('settings', 0.35) + 4)
    for (const label of ['模糊半径', '噪点', '亮度', '对比度', '饱和度']) {
      const control = settings.get('[data-control=' + settings.attributes('data-focus') + ']')
      expect(control.get('span').text()).toBe(label)
      expect(settings.get('.guide-current strong').text()).toBe(label)
      const first = control.get('b').text()
      await tick(ticks('settings', 0.1))
      expect(control.get('b').text()).not.toBe(first)
      await tick(ticks('settings', 0.03))
    }
    await tick(5)
    expect(settings.find('.android-dock').exists()).toBe(false)
    expect(settings.get('.style-modes [data-selected=true]').text()).toBe('浅色模式')
    expect(settings.findAll('.style-slider')).toHaveLength(5)
  })

  it('keeps the phone and enlarged speed traces in sync without shifting their scale', async () => {
    const speed = render().get('[data-preview=speed]')
    expect(speed.find('.pm-speed-axis, .pm-speed-times').exists()).toBe(false)
    const curves = speed.findAll('.speed-curve').map((curve) => curve.attributes('d'))
    const paths = speed.findAll('clipPath').map((path) => path.attributes('id'))
    const widths = () => speed.findAll('defs rect').map((rect) => Number(rect.attributes('width')))
    expect(new Set(paths).size).toBe(4)
    expect(widths()).toEqual([0, 0, 0, 0])

    visibility(speed.element, 0.8)
    await tick(ticks('speed', 0.35))
    const mid = widths()
    expect(mid).toHaveLength(4)
    expect(mid.every((width) => width > 5 && width < 295)).toBe(true)
    expect(mid.slice(0, 2)).toEqual(mid.slice(2))
    for (const plot of speed.findAll('.pm-speed-plot')) {
      expect(plot.find('line, .speed-sample').exists()).toBe(false)
      expect(plot.find('linearGradient').exists()).toBe(true)
    }
    expect(
      speed.findAll('.speed-trace-head').map((point) => {
        const x = point.attributes('cx')!
        expect(x.endsWith('%')).toBe(true)
        return parseFloat(x) * 3
      })
    ).toEqual(mid.map((width) => expect.closeTo(width, 4)))
    expect(speed.get('.speed-summary-line').text()).toContain('双向测速中')
    expect(speed.findAll('.speed-curve').map((curve) => curve.attributes('d'))).toEqual(curves)

    await tick(ticks('speed', 0.75))
    expect(widths()).toEqual([300, 300, 300, 300])
    for (const plot of speed.findAll('.pm-speed-plot')) {
      expect(plot.findAll('.speed-cursor-layer circle')).toHaveLength(1)
    }
    expect(speed.findAll('.pm-speed-headline strong').map((rate) => rate.text())).toEqual([
      '508',
      '84.2',
      '508',
      '84.2',
    ])
  })

  it('plays one desktop work area at a time and lets an interrupted shot finish later', async () => {
    const page = render()
    const lock = page.get('[data-preview=desktop-lock]')
    const ping = page.get('[data-preview=desktop-test]')
    expect(lock.get('.reel-toolbar').text()).toContain('锁频')
    expect(lock.get('.reel-state').text()).toContain('未锁定')
    expect(ping.get('.reel-chart').text()).toContain('0 / 10')
    visibility(lock.element, 1)
    visibility(ping.element, 0.4)
    await tick(ticks('desktop-lock', 0.37))
    expect(lock.get('.reel-band-row [data-selected=true]').text()).toBe('B08')
    expect(lock.get('.reel-state').text()).toContain('未锁定')
    expect(ping.get('.reel-chart').text()).toContain('0 / 10')

    visibility(lock.element, 0)
    visibility(ping.element, 1)
    await tick(ticks('desktop-test') + 6)
    expect(lock.get('.reel-state').text()).toContain('未锁定')
    expect(ping.get('.reel-chart').text()).toContain('10 / 10')
    expect(ping.get('.reel-result-tiles').text()).toContain('24.1 ms')

    visibility(ping.element, 0)
    visibility(lock.element, 1)
    await tick(ticks('desktop-lock', 0.27))
    expect(lock.get('.reel-state').text()).toContain('回读中')
    await tick(ticks('desktop-lock', 0.5))
    expect(lock.get('.reel-state').text()).toContain('已锁定')
    expect(lock.get('.reel-state').text()).toContain('B8')
    expect(frames.size).toBe(0)
  })

  it('keeps deep links and every finished example readable with reduced motion', async () => {
    const page = render()
    visibility(page.get('[data-preview=connect]').element, 1)
    expect(frames.size).toBe(1)
    prefersReducedMotion = true
    changePreference()
    await tick()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(frames.size).toBe(0)
    expect(page.attributes('data-reduced')).toBe('true')
    expect(page.findAll('.showcase-preview[data-held=true]')).toHaveLength(chapters.length)
    expect(
      page.findAll('article.showcase-chapter').map((article) => article.attributes('id'))
    ).toEqual(chapters.slice(1).map(({ scene }) => 'film-' + scene))
    expect(page.get('#desktop').text()).toContain('桌面连接看板')
    expect(page.findAll('.sp-bands li').map((band) => band.text().replace(/\s/g, ''))).toEqual([
      '2.4GHz',
      '5GHz',
    ])
    expect(linkedScene('lock')).toBe('lock')
    expect(linkedScene('speed')).toBe('speed')
    expect(linkedScene('bogus')).toBeUndefined()
  })
})
