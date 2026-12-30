<script setup lang="ts">
import { computed } from 'vue'
import ConnectionRates from './ConnectionRates.vue'
import { deviceStats, radioNeighbors } from '@/data/androidPreview'
import { handsetLockBands as bandGroups, handsetLockNr, mobileNetwork } from '@/data/radioPreview'
import SiteIcon from '../SiteIcon.vue'
import AndroidGlyph from './AndroidGlyph.vue'
import AndroidCarrierTable from './AndroidCarrierTable.vue'
import FilmTrace from './FilmTrace.vue'
import {
  cellFacts,
  finalPower,
  finalRadio,
  radioCarriers as carriers,
  showcaseCarrier,
} from './data'
import { ease, level, score, span } from './quality'
import { beats } from './tour'
import { guideFrame, materialFrame } from './guide'
import '@/styles/radio-scene.css'

const props = defineProps<{
  scene: 'connect' | 'links' | 'neighbors' | 'lock' | 'tests' | 'settings'
  progress: number
  panels?: boolean
  compact?: boolean
}>()

const carrier = computed(() => showcaseCarrier(props.progress))
const secondaryPower = ['18 dBm', '-6 dBm', '21 dBm', '-3 dBm']
const detail = carriers[1]
const detailRows = [
  ['类型', '辅载波 (SCC)'],
  ...cellFacts.map(([name], i) => [name, detail.values[i]]).filter(([, value]) => value),
  ['RSRP', detail.rf[0] + ' dBm'],
  ['RSRQ', detail.rf[1] + ' dB'],
  ['SINR', detail.rf[2] + ' dB'],
  ['激活状态', '已激活'],
]
const inspecting = computed(
  () => props.progress >= beats.carrierMenu && props.progress < beats.carrierChange
)
const deviceDetails = deviceStats.filter(
  ([key]) => !['设备型号', '软件版本', '下载速率', '上传速率'].includes(key)
)
const readings = computed(() =>
  finalRadio.map(({ label }, index) => {
    const value = carrier.value.rf[index]!
    const levels = carriers.map((item) => level(label, item.rf[index]!)!)
    return {
      label,
      value,
      unit: ['dBm', 'dB', 'dB', 'dBm', ''][index],
      quality: level(label, value),
      from: score[levels[0]!],
      to: score[levels[1]!],
    }
  })
)
const tests = [
  ['Ping', '就绪', 'send'],
  ['测速', '就绪', 'timer'],
  ['路由测试', '就绪', 'link'],
  ['会话数', '就绪', 'check'],
  ['Wi-Fi 信道', '周边扫描', 'sliders'],
] as const
const strengths = radioNeighbors.map((cell) => Number(cell.rsrp))
const rsrpScale = { min: -120, max: -90 }
const best = strengths.indexOf(Math.max(...strengths))
const spread = strengths[best]! - Math.min(...strengths)
const currentNeighbor = computed(() =>
  props.progress >= 0.77 ? best : Math.floor((props.progress / 0.77) * radioNeighbors.length)
)
const comparison = computed(() => ease(span(props.progress, 0.77, 0.98)))
const secondaryRole = computed(() => props.progress >= beats.androidRole)
const selectedBand = computed(() => (props.progress >= beats.androidBand ? handsetLockNr.band : ''))
const primaryBands = ['B8', 'N28']
const debugHome = computed(() => !props.panels && props.progress < beats.debugDetail)
const applying = computed(
  () => props.progress >= beats.androidApply && props.progress < beats.androidReadback
)
const applied = computed(() => props.progress >= beats.androidReadback)
const settingsDetail = computed(() => props.panels || props.progress >= beats.appearance)
const styleLight = computed(() => props.progress >= beats.light)
const material = computed(() => materialFrame(props.progress))
const preview = computed(() => {
  const [radius, noise, brightness, contrast, saturation] = material.value
  return {
    '--blur': radius!.value + 'px',
    '--grain': noise!.value * 12,
    '--brightness': 1 + brightness!.value,
    '--contrast': contrast!.value,
    '--saturation': saturation!.value,
  }
})
const activeTest = computed(() => guideFrame('tests', props.progress).index)
const power = computed(() =>
  finalPower.map(({ label, value }, i) => {
    const reading = carrier.value.type === 'P' ? value : secondaryPower[i]!
    const quality = level(label, parseFloat(reading))!
    return { label, reading, quality, fill: score[quality] }
  })
)
const readingFill = computed(() => 0.36 + 0.64 * span(props.progress, 0.02, 0.065))
</script>

<template>
  <div class="radio-scene" :data-radio-scene="scene">
    <template v-if="scene === 'connect'">
      <section class="android-card rs-overview">
        <header class="rs-operator">
          <b>{{ mobileNetwork.operator }}</b
          ><span>{{ mobileNetwork.mode }}</span>
          <div class="rs-signal">
            <AndroidGlyph name="signal" /><SiteIcon name="plug" :size="17" />
          </div>
        </header>
        <p><i></i>已连接 · AMBR 未获取 <span class="rs-ambr">获取</span></p>
      </section>
      <ConnectionRates :progress />
      <section class="android-card rs-cell" :data-carrier="carrier.label">
        <i v-if="!compact" class="hero-wire-pin" data-wire-source="cell" aria-hidden="true"></i>
        <FilmTrace />
        <header class="android-card-heading">
          <h3>连接小区</h3>
          <span>{{ carriers.length }}CC · 点击查看详情</span>
        </header>
        <AndroidCarrierTable :selected="carrier.label" />
      </section>
      <section class="android-card rs-rf" :style="{ '--reading-fill': readingFill }">
        <i v-if="!compact" class="hero-wire-pin" data-wire-source="radio" aria-hidden="true"></i>
        <FilmTrace />
        <header class="android-card-heading">
          <h3>射频质量</h3>
          <span>{{ carrier.label }}</span>
        </header>
        <dl class="rs-metrics rs-rf-readings">
          <div v-for="metric in readings" :key="metric.label" :data-quality="metric.quality">
            <dt>{{ metric.label }}</dt>
            <dd :key="metric.value">
              {{ metric.value }}<small>{{ metric.unit }}</small>
            </dd>
            <i :style="{ '--strength-from': metric.from, '--strength-to': metric.to }"></i>
          </div>
        </dl>
      </section>
      <section class="android-card rs-phone-power">
        <header class="android-card-heading">
          <h3>当前功率</h3>
          <span>{{ carrier.label }}</span>
        </header>
        <dl class="rs-metrics">
          <div v-for="metric in power" :key="metric.label" :data-quality="metric.quality">
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.reading }}</dd>
            <i :style="{ '--power-fill': metric.fill }"></i>
          </div>
        </dl>
      </section>
      <div class="rs-pair">
        <section class="android-card">
          <header class="android-card-heading"><h3>蜂窝参数</h3></header>
          <div class="rs-kv">
            <span>↓ Mod</span><b>{{ carrier.type === 'P' ? '256QAM' : '64QAM' }}</b
            ><span>MCS</span><b>{{ carrier.type === 'P' ? 24 : 18 }}</b
            ><span>RANK</span><b>2</b>
          </div>
        </section>
        <section class="android-card">
          <header class="android-card-heading">
            <h3>设备信息</h3>
            <span>5G CPE</span>
          </header>
          <div class="rs-kv">
            <span>WLAN接入</span><b>1</b><span>本月下载</span><b>9.41 GB</b><span>本月上传</span
            ><b>931.6 MB</b>
          </div>
        </section>
      </div>
      <div v-if="inspecting" class="rs-dialog-layer">
        <div class="rs-detail">
          <h3>{{ detail.label }} · {{ detail.values[0] }}</h3>
          <dl>
            <div v-for="[name, value] in detailRows" :key="name">
              <dt>{{ name }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
          <footer><span>关闭</span><b>设为当前展示</b></footer>
        </div>
      </div>
    </template>

    <template v-else-if="scene === 'links'">
      <section class="android-card rs-ca">
        <header class="android-card-heading">
          <div>
            <h3>连接小区</h3>
            <span>{{ carriers.length }}CC</span>
          </div>
        </header>
        <AndroidCarrierTable :selected="carriers[0].label" />
      </section>
      <section class="android-card rs-power">
        <header class="android-card-heading">
          <h3>当前功率</h3>
          <span>NR PCC</span>
        </header>
        <dl class="rs-metrics">
          <div v-for="metric in finalPower" :key="metric.label">
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
          </div>
        </dl>
      </section>
      <section class="android-card rs-link">
        <div>
          <h3>↓ 下行参数</h3>
          <span>Mod 256QAM</span><span>MCS 24</span><span>RANK 2</span>
        </div>
        <div>
          <h3>↑ 上行参数</h3>
          <span>Mod 64QAM</span><span>MCS 16</span>
        </div>
      </section>
    </template>

    <template v-else-if="scene === 'neighbors'">
      <section v-if="!panels" class="android-card rs-device">
        <header class="android-card-heading">
          <h3>设备信息</h3>
          <span>H153-381 · H6623SP2C233</span>
        </header>
        <dl class="rs-metrics rs-device-stats">
          <div v-for="[label, value] in deviceDetails" :key="label">
            <dt>{{ label }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
      </section>
      <section
        v-if="panels"
        class="cell-comparison"
        :style="{
          '--result': comparison,
          '--weakest': span(Math.min(...strengths), rsrpScale.min, rsrpScale.max),
          '--strongest': span(strengths[best]!, rsrpScale.min, rsrpScale.max),
        }"
        :data-pci="radioNeighbors[currentNeighbor]!.pci"
      >
        <header>
          <strong>LTE {{ radioNeighbors[0]!.band }}</strong>
          <span>EARFCN {{ radioNeighbors[0]!.arfcn }}</span>
        </header>
        <div class="comparison-labels">
          <span>小区 PCI</span>
          <span class="comparison-power">
            <span>RSRP (dBm)</span>
            <span class="comparison-scale">{{ rsrpScale.min }} 至 {{ rsrpScale.max }}</span>
          </span>
          <span>RSRQ (dB)</span>
        </div>
        <ul>
          <li
            v-for="(cell, index) in radioNeighbors"
            :key="cell.pci"
            :data-current="currentNeighbor === index"
            :style="{
              '--reveal': ease(span(progress, index * 0.19, index * 0.19 + 0.38)),
              '--level': span(strengths[index]!, rsrpScale.min, rsrpScale.max),
            }"
          >
            <b>{{ cell.pci }}</b>
            <div>
              <i aria-hidden="true"
                ><span v-if="index === best && spread" class="comparison-span"
                  >{{ spread }} dB</span
                ></i
              ><strong>{{ cell.rsrp }}</strong>
            </div>
            <span>{{ cell.rsrq }}</span>
          </li>
        </ul>
        <p class="comparison-result">
          <SiteIcon name="signal" :size="20" />
          <span
            >PCI {{ radioNeighbors[best]!.pci }} 的 RSRP 最高，强弱相差 <b>{{ spread }} dB</b></span
          >
        </p>
      </section>
      <section
        v-else
        class="android-card rs-neighbors"
        :data-pci="radioNeighbors[currentNeighbor]!.pci"
      >
        <header class="android-card-heading">
          <h3>邻区信息</h3>
          <b>{{ radioNeighbors.length }}</b
          ><span>点按可锁</span><SiteIcon name="chevron" :size="15" />
        </header>
        <ul class="neighbor-cells">
          <li
            v-for="(cell, index) in radioNeighbors"
            :key="cell.pci"
            :data-quality="level('RSRP', Number(cell.rsrp))"
            :data-current="index === currentNeighbor"
          >
            <div>
              <b>{{ cell.band }}</b
              ><strong>PCI {{ cell.pci }}/{{ Number(cell.pci) % 3 }}</strong
              ><em v-if="index === best">最强</em><strong>{{ cell.rsrp }} <small>dBm</small></strong
              ><SiteIcon name="lock" :size="12" />
            </div>
            <div>
              <span
                >ARFCN <b>{{ cell.arfcn }}</b></span
              ><span
                >RSRQ <b :data-quality="level('RSRQ', Number(cell.rsrq))">{{ cell.rsrq }}</b></span
              ><span>SINR -</span>
            </div>
          </li>
        </ul>
      </section>
    </template>

    <template v-else-if="scene === 'lock'">
      <div v-if="debugHome" class="debug-home">
        <header>
          <div>
            <h3>调试</h3>
            华为
          </div>
          <span><SiteIcon name="refresh" :size="13" />刷新状态</span>
        </header>
        <h4>网络设置</h4>
        <section class="android-card">
          <b>网络首选</b>
          <div class="debug-mode"><b>自动</b><span>仅 5G</span><span>仅 4G</span></div>
          <div class="debug-mode"><b>SA + NSA</b><span>仅 SA</span><span>仅 NSA</span></div>
        </section>
        <div class="rs-pair">
          <section class="android-card" :data-opening="progress > 0.12">
            <b>锁频段</b><span>B8 · N28</span><strong>点击配置 ›</strong>
          </section>
          <section class="android-card">
            <b>高级锁定</b><span>未锁定</span><strong>点击配置 ›</strong>
          </section>
        </div>
        <section class="android-card">设备短信</section>
      </div>
      <template v-else>
        <div v-if="panels" class="debug-route">
          调试 <SiteIcon name="chevron" :size="18" /> 网络设置
          <SiteIcon name="chevron" :size="18" /> <b>锁频段</b>
        </div>
        <section class="android-card rs-lock" :data-role="secondaryRole ? 'Scell' : 'Pcell+Scell'">
          <div class="rs-role-card">
            <div class="rs-roles">
              <span :data-current="!secondaryRole">主+辅 (P+S)</span>
              <span :data-current="secondaryRole">仅辅 (S)</span>
            </div>
            <p>
              {{
                secondaryRole
                  ? '点击频段设为仅辅小区（·S）；·P 表示当前主或辅小区频段。'
                  : '点击频段设为主或辅小区（·P）；·S 表示当前仅辅小区频段。'
              }}
            </p>
          </div>
          <section v-for="(options, group) in bandGroups" :key="group" class="rs-band-group">
            <h4>
              {{ group }} 频段<span
                >{{
                  options.filter((b) => primaryBands.includes(b) || b === selectedBand).length
                }}/{{ options.length }}</span
              >
            </h4>
            <ul class="rs-band-grid">
              <li
                v-for="band in options"
                :key="band"
                :data-selected="band === selectedBand || primaryBands.includes(band)"
                :data-secondary="band === selectedBand"
                :data-target="band === handsetLockNr.band || undefined"
              >
                {{ band
                }}{{ primaryBands.includes(band) ? '·P' : band === selectedBand ? '·S' : '' }}
              </li>
            </ul>
          </section>
        </section>
        <p class="rs-lock-result" :data-applied="applied">
          <SiteIcon :name="applied ? 'check' : 'lock'" :size="14" />
          {{
            applied
              ? '设备回读：N28·P / ' + selectedBand + '·S'
              : applying
                ? '正在回读设备配置…'
                : '频段配置'
          }}
        </p>
        <div v-if="!panels" class="rs-lock-actions">
          <span>解除频段锁定</span
          ><span class="rs-apply" :data-applying="applying">{{
            applying ? '处理中…' : '应用锁频段'
          }}</span>
        </div>
      </template>
    </template>

    <template v-else-if="scene === 'tests'">
      <h3 class="rs-page-title">测试</h3>
      <section class="android-card rs-test-menu">
        <header class="android-card-heading"><h3>网络诊断</h3></header>
        <ul class="rs-list">
          <li
            v-for="([title, status, icon], index) in tests"
            :key="title"
            :data-current="index === activeTest"
          >
            <i><SiteIcon :name="icon" :size="17" /></i><b>{{ title }}</b
            ><span>{{ status }}</span
            ><SiteIcon class="rs-row-chevron" name="chevron" :size="12" />
          </li>
        </ul>
      </section>
    </template>

    <template v-else-if="!settingsDetail">
      <div class="settings-workbench">
        <header>
          <h3>设置</h3>
          <span>v3.7.2-R-Beta</span>
        </header>
        <section class="android-card">
          <div><SiteIcon name="check" /><b>华为</b><span>已连接</span></div>
          <p>http://192.168.8.1</p>
          <div class="rs-pair">
            <div>刷新策略<b>实时 1s</b></div>
            <div>SSH 会话<b>未启用</b></div>
          </div>
        </section>
        <h4>个性化与扩展</h4>
        <ul class="android-card rs-list">
          <li><SiteIcon name="sliders" />展示设置<span>缩放、卡片排版与质量样式</span></li>
          <li :data-current="progress > 0.08">
            <SiteIcon name="wallpaper" />界面风格<span>跟随系统 · 悬浮底栏</span>
          </li>
          <li><SiteIcon name="code" />插件管理<span>0 已启用</span></li>
        </ul>
        <h4>维护与关于</h4>
        <ul class="android-card rs-list">
          <li><SiteIcon name="download" />软件更新<span>检查</span></li>
          <li><SiteIcon name="log" />诊断与日志</li>
          <li><SiteIcon name="info" />关于应用<span>v3.7.2-R-Beta</span></li>
          <li><SiteIcon name="activity" />赞赏与支持</li>
        </ul>
      </div>
    </template>

    <div v-else class="rs-appearance" :style="preview">
      <div class="material-sample">
        <div>
          <small
            >实时模糊预览 · RSRP -82 dBm <b>{{ material[0]!.text }}</b></small
          >
          <strong>482.6 Mbps</strong>
          <small>对比 {{ material[3]!.text }} · 饱和 {{ material[4]!.text }}</small>
        </div>
      </div>
      <section class="android-card rs-appearance-controls">
        <h3>外观与导航</h3>
        <span>颜色模式</span>
        <div class="style-modes">
          <span :data-selected="styleLight">浅色模式</span><span>深色模式</span
          ><span :data-selected="!styleLight">跟随系统</span>
        </div>
        <div>
          底部导航栏样式 <b>悬浮底栏 <SiteIcon name="chevron" :size="13" /></b>
        </div>
        <div>导航栏模糊<i class="native-toggle is-on"></i></div>
      </section>
      <section class="android-card rs-wallpaper">
        <header class="android-card-heading">
          <h3>页面壁纸</h3>
          <span>恢复默认</span>
        </header>
        <div class="rs-wallpaper-preview">
          <i><SiteIcon name="wallpaper" :size="20" /></i><span>选择图片</span>
        </div>
      </section>
      <section class="android-card rs-style-card">
        <header class="android-card-heading">
          <h3>卡片模糊与材质</h3>
          <span>恢复默认</span>
        </header>
        <div>卡片模糊 <span class="native-toggle is-on"></span></div>
        <div
          v-for="control in material"
          :key="control.key"
          class="style-slider"
          :data-control="control.key"
          :style="{ '--fill': control.fill }"
        >
          <span>{{ control.label }}</span
          ><b>{{ control.text }}</b
          ><i></i>
        </div>
      </section>
    </div>
  </div>
</template>
