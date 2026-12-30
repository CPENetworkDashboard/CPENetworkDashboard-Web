import { ease, pop, span } from './quality'
import type { SceneId } from './film'
import { beats } from './tour'

// Bounds, increments and readout precision follow DashboardSliderSetting in SettingsScreen.kt.
export const materialControls = [
  {
    key: 'radius',
    label: '模糊半径',
    hint: '柔化卡片背后的壁纸细节。',
    min: 1,
    max: 10,
    step: 1,
    initial: 3,
    end: 10,
    digits: 0,
    unit: ' dp',
  },
  {
    key: 'noise',
    label: '噪点',
    hint: '为玻璃表面加一层细微颗粒。',
    min: 0,
    max: 0.02,
    step: 0.001,
    initial: 0,
    end: 0.012,
    digits: 3,
    unit: '',
  },
  {
    key: 'brightness',
    label: '亮度',
    hint: '调亮或压暗卡片背后的图像。',
    min: -1,
    max: 1,
    step: 0.05,
    initial: -0.25,
    end: 0.1,
    digits: 2,
    unit: '',
  },
  {
    key: 'contrast',
    label: '对比度',
    hint: '拉开背景亮部与暗部的差距。',
    min: 0,
    max: 2,
    step: 0.05,
    initial: 0.75,
    end: 1.15,
    digits: 2,
    unit: 'x',
  },
  {
    key: 'saturation',
    label: '饱和度',
    hint: '让透过卡片的颜色更鲜明。',
    min: 0,
    max: 2,
    step: 0.05,
    initial: 0.45,
    end: 1.25,
    digits: 2,
    unit: 'x',
  },
] as const

type Focus = { at: number; key: string; label: string; hint: string }
const step = (at: number, key: string, label: string, hint: string): Focus => ({
  at,
  key,
  label,
  hint,
})
const settingsStart = 0.35
const sliderSpan = (1 - settingsStart) / materialControls.length
export const guide: Record<SceneId, Focus[]> = {
  connect: [
    step(0.065, 'overview', '连接状态', '确认运营商、网络制式和连接状态。'),
    step(0.18, 'rates', '实时速率', '对照最近 24 秒的下载和上传曲线。'),
    step(0.3, 'cell', '连接小区', '用频段和 PCI 区分主、辅载波。'),
    step(beats.carrierMenu, 'detail', '小区详情', '切换观察对象，不改变设备驻网。'),
    step(beats.carrierChange, 'rf', '射频质量', '对比信号强度、接收质量和干扰。'),
    step(0.65, 'power', '当前功率', '查看各上行信道的发射功率。'),
    step(0.77, 'modem', '蜂窝参数', '查看调制方式、编码和传输层数。'),
    step(0.885, 'device', '设备信息', '核对接入数量和本月流量。'),
  ],
  links: [
    step(0.08, 'links', '载波列表', '按频段、频点和 PCI 识别小区。'),
    step(0.4, 'power', '上行功率', '比较各上行信道的发射功率。'),
    step(0.7, 'modem', '上下行参数', '分别查看上下行调制方式。'),
  ],
  neighbors: [
    step(0.06, 'nearby', '同频邻区', '用 PCI 区分同一频点的小区。'),
    step(0.53, 'strongest', '信号对比', '比较 RSRP，找出信号最强的邻区。'),
  ],
  lock: [
    step(0.04, 'debug', '网络设置', '从调试页进入锁频段。'),
    step(beats.debugDetail, 'role', '频段角色', '指定哪些频段只能用作辅小区。'),
    step(0.47, 'nr', 'NR 频段', '为 N41 指定仅辅小区角色。'),
    step(beats.androidApply, 'apply', '应用与回读', '核对设备实际返回的配置。'),
  ],
  tests: [
    step(0.04, 'ping', 'Ping', '检查往返时延和丢包率。'),
    step(0.23, 'speed', '测速', '测量下载与上传速率。'),
    step(0.42, 'route', '路由测试', '查看到达目标前经过的节点。'),
    step(0.61, 'sessions', '会话数', '查看当前网络会话数量。'),
    step(0.8, 'channels', 'Wi-Fi 信道', '扫描附近热点的信道分布。'),
  ],
  speed: [
    step(0.08, 'down', '下载速率', '观察下载过程中速率的波动。'),
    step(0.51, 'up', '上传速率', '对照上行曲线、峰值和已用流量。'),
  ],
  wifi: [
    step(0.04, 'spectrum', '信道分布', '曲线越宽，热点占用的带宽越大。'),
    step(0.65, 'hotspots', '附近热点', '逐个核对主信道、带宽和信号强度。'),
  ],
  settings: [
    step(0.02, 'workbench', '界面风格', '在设置中调整看板的外观。'),
    step(0.16, 'modes', '颜色模式', '选择浅色、深色或跟随系统。'),
    ...materialControls.map(({ key, label, hint }, i) =>
      step(settingsStart + i * sliderSpan, key, label, hint)
    ),
  ],
  'desktop-connect': [
    step(0.2, 'connection', '设备连接', '先确认当前连接的设备。'),
    step(0.46, 'primary', '当前小区', '查看驻留小区的频段与频点。'),
    step(0.73, 'quality', '射频质量', '移动设备时对照信号变化。'),
  ],
  'desktop-lock': [
    step(0.16, 'bands', '选择频段', '在 LTE 列表中选择 B8。'),
    step(0.65, 'state', '当前状态', '从设备回读实际锁定的频段。'),
  ],
  'desktop-test': [
    step(0.07, 'target', '测试目标', '指定目标地址与发送次数。'),
    step(0.45, 'chart', '往返时延', '逐次查看响应时间的波动。'),
    step(0.77, 'result', '测试结果', '核对收发次数与丢包情况。'),
  ],
}

export function guideFrame(scene: SceneId, time: number) {
  const steps = guide[scene]
  const index = steps.findIndex((_, i) => time < (steps[i + 1]?.at ?? Infinity))
  const item = steps[index]!
  const phase = span(time, item.at, steps[index + 1]?.at ?? 1)
  const rise = span(phase, 0, 0.25)
  const settle = ease(span(phase, 0.8, 1))
  const lift = (0.55 * ease(rise) + 0.45 * pop(rise)) * (1 - settle)
  return { item, index, phase, lift, visible: time >= item.at && time < 1 }
}

export function materialFrame(time: number) {
  return materialControls.map((control, i) => {
    const start = settingsStart + sliderSpan * i
    const t = ease(span(time, start + 0.2 * sliderSpan, start + 0.74 * sliderSpan))
    const { initial, end, min, max, step, digits, unit } = control
    const value = Number(
      (initial + step * Math.round(((end - initial) * t) / step)).toFixed(digits)
    )
    return {
      ...control,
      value,
      text: value.toFixed(digits) + unit,
      fill: ((value - min) / (max - min)) * 100 + '%',
    }
  })
}
