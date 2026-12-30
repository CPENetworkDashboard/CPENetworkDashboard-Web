import type { SceneId } from './film'
import { ease, span } from './quality'

export const beats = {
  panelStart: 0.95,
  panelFinish: 1,
  desktopAssembled: 0.2,
  carrierMenu: 0.42,
  carrierChange: 0.535,
  appearance: 0.16,
  light: 0.245,
  debugDetail: 0.22,
  androidRole: 0.29,
  androidBand: 0.5,
  androidApply: 0.68,
  androidReadback: 0.88,
  desktopBand: 0.28,
  desktopApply: 0.55,
  desktopReadback: 0.8,
  speedStart: 0.14,
  speedFinish: 0.88,
  pingFirst: 0.14,
  pingLast: 0.87,
} as const

const durations: Partial<Record<SceneId, number>> = {
  connect: 19200,
  links: 6900,
  neighbors: 4800,
  lock: 8900,
  tests: 10800,
  settings: 15800,
  speed: 5400,
  wifi: 5800,
  'desktop-connect': 7800,
  'desktop-lock': 5200,
  'desktop-test': 6400,
}

export const sceneDuration = (scene: SceneId) => durations[scene] ?? 1750

/** The outlines and the real interface advance on the same playhead as the demo. */
export function assemblyFrame(scene: SceneId, progress: number) {
  // The opening assembly has its own short beat, independent of the reading time.
  const local =
    scene === 'connect'
      ? span(progress, 0, 0.136)
      : scene === 'desktop-connect'
        ? span(progress, 0, 0.28)
        : progress
  const trace = (start: number, end: number) => span(progress, start, end)
  const arrive = (start: number, end: number) => ease(trace(start, end))
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const easeBoth = (start: number, end: number) => smooth(trace(start, end))
  const build = (start: number, end: number) => smooth(span(local, start, end))
  const ink = (start: number, end: number, fade: number) =>
    (0.44 + 0.56 * trace(start, end)) * (1 - trace(end, fade))
  const accent = (start: number, peak: number, end: number) =>
    easeBoth(start, peak) * (1 - easeBoth(peak, end))
  const lockFeedback = (apply: number, readback: number) => ({
    '--apply-fill': easeBoth(apply, readback),
    '--apply-ink': accent(apply - 0.045, apply + 0.035, readback + 0.025),
    '--readback-in': arrive(readback, readback + 0.1),
    '--readback-ink': accent(readback, readback + 0.028, 1),
  })

  const layers = {
    '--first': arrive(0.04, 0.4),
    '--second': arrive(0.13, 0.6),
    '--third': arrive(0.23, 0.75),
  }

  if (scene === 'connect') {
    const change = beats.carrierChange
    const signal = (delay: number) => {
      const start = change - 0.014 + delay
      const land = change + 0.116 + delay
      return {
        travel: trace(start, land + 0.068),
        ink: accent(start, start + 0.035, land + 0.068),
        land: arrive(land, land + 0.142),
        landInk: accent(land, land + 0.038, land + 0.142),
      }
    }
    const cell = signal(0)
    const radio = signal(0.027)
    return {
      ...layers,
      '--assembly': build(0.04, 0.46),
      '--first': easeBoth(beats.panelStart, 0.988),
      '--second': easeBoth(0.96, beats.panelFinish),
      '--glint': build(0.24, 0.34) * (1 - build(0.34, 0.46)),
      '--glint-position': build(0.24, 0.46),
      '--shell-trace': span(local, 0, 0.24),
      '--shell-ink': 1 - build(0.24, 0.46),
      '--overview-in': build(0.035, 0.235),
      '--cell-in': build(0.075, 0.275),
      '--carrier-in': build(0.115, 0.315),
      '--rf-in': build(0.155, 0.355),
      '--power-in': build(0.195, 0.395),
      '--dock-in': build(0.235, 0.435),
      '--menu-in':
        arrive(beats.carrierMenu, beats.carrierMenu + 0.017) *
        (1 - easeBoth(change - 0.016, change)),
      '--reading-ink': accent(change - 0.038, change, change + 0.085),
      '--reading-shift':
        progress < change
          ? -easeBoth(change - 0.038, change)
          : 1 - easeBoth(change, change + 0.085),
      '--carrier-focus': accent(change - 0.024, change + 0.028, change + 0.23),
      '--carrier-mix': easeBoth(change, change + 0.19),
      '--handoff': easeBoth(change - 0.035, change + 0.065),
      '--wave-front': arrive(change - 0.035, 1),
      '--wave-light': accent(change - 0.035, change + 0.055, 1),
      '--cell-trace': span(local, 0.065, 0.27),
      '--cell-ink': 1 - build(0.27, 0.425),
      '--rf-trace': span(local, 0.16, 0.34),
      '--rf-ink': 1 - build(0.34, 0.49),
      '--signal-run': cell.travel,
      '--signal-ink': cell.ink,
      '--signal-land': cell.land,
      '--signal-land-ink': cell.landInk,
      '--radio-run': radio.travel,
      '--radio-ink': radio.ink,
      '--radio-land': radio.land,
      '--radio-land-ink': radio.landInk,
    }
  }

  if (scene.startsWith('desktop-')) {
    return {
      ...layers,
      ...(scene === 'desktop-connect'
        ? {
            '--orbit': 1 - easeBoth(0.03, beats.desktopAssembled),
            '--rail-in': build(0.04, 0.31),
            '--header-in': build(0.09, 0.35),
            '--connection-in': build(0.15, 0.41),
            '--primary-in': build(0.21, 0.48),
            '--quality-in': build(0.28, 0.55),
            '--power-in': build(0.35, 0.62),
            '--link-in': build(0.41, 0.68),
            '--radio-sampled': easeBoth(0.52, 0.84),
            '--power-sampled': easeBoth(0.64, 0.96),
          }
        : {}),
      ...(scene === 'desktop-lock' ? lockFeedback(beats.desktopApply, beats.desktopReadback) : {}),
      '--window-in': arrive(0, 0.34),
      '--window-trace': trace(0, 0.29),
      '--window-ink': ink(0, 0.29, 0.52),
      '--work-trace': trace(0.09, 0.38),
      '--work-ink': ink(0.09, 0.38, 0.59),
    }
  }

  return {
    ...layers,
    ...(scene === 'lock'
      ? {
          ...lockFeedback(beats.androidApply, beats.androidReadback),
          '--lte-enter': easeBoth(beats.debugDetail, 0.36),
          '--nr-enter': easeBoth(0.26, 0.42),
          '--role-position': easeBoth(beats.androidRole - 0.04, beats.androidRole + 0.04),
          '--band-contact': accent(
            beats.androidBand - 0.05,
            beats.androidBand,
            beats.androidBand + 0.1
          ),
          '--page-in': arrive(beats.debugDetail, beats.debugDetail + 0.12),
        }
      : {}),
    '--shell-trace': trace(0, 0.27),
    ...(scene === 'settings'
      ? { '--page-in': arrive(beats.appearance, beats.appearance + 0.03) }
      : {}),
    '--shell-ink': ink(0, 0.27, 0.51),
  }
}
