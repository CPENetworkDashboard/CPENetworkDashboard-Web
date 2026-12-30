<script setup lang="ts">
import { computed, type Ref } from 'vue'
import FilmArtwork from './FilmArtwork.vue'
import { guide, guideFrame } from './guide'
import '@/styles/guided-tour.css'
import { usesCompactHandset, type SceneId } from './film'
import { showcaseCarrier } from './data'
import { beats } from './tour'

import { handsetLockNr } from '@/data/radioPreview'
import SiteIcon from '../SiteIcon.vue'

const props = defineProps<{
  scene: SceneId
  playhead: Readonly<Ref<number>>
  caption: string
  compact?: boolean
  overview?: boolean
}>()
const frame = computed(() => props.playhead.value)
const shot = computed(() => guideFrame(props.scene, frame.value))
const opening = computed(() => props.scene === 'connect')
const carrier = computed(() => showcaseCarrier(frame.value))
const lockStep = computed(() => {
  if (frame.value >= beats.androidReadback) return '设备回读：N28·P / ' + handsetLockNr.band + '·S'
  if (frame.value >= beats.androidApply) return '正在回读设备配置…'
  if (frame.value >= beats.androidBand) return `已选择 ${handsetLockNr.band}`
  if (frame.value >= beats.androidRole) return '选择辅小区频段'
  return frame.value < beats.debugDetail ? '调试 · 网络设置' : '主+辅 (P+S)'
})
const android = computed(() => !opening.value && !props.scene.startsWith('desktop-'))
const handsetOnly = computed(() => props.compact && usesCompactHandset(props.scene, props.overview))
const artworkLabel = computed(() => {
  if (opening.value)
    return 'Android 连接页显示实时速率和两条载波。查看 N79 小区详情并设为当前展示，射频读数随之更新。'
  if (handsetOnly.value) return props.caption + '示例'
  return undefined
})
</script>

<template>
  <figure
    class="showcase-preview"
    :class="{ 'showcase-preview-hero': opening }"
    :data-preview="scene"
    :data-held="frame === 1"
    :data-focus="shot.visible ? shot.item.key : undefined"
    :style="{ '--zoom': shot.lift.toFixed(4), '--phase': shot.phase.toFixed(4) }"
  >
    <div
      :class="{
        'showcase-hero-art': opening,
        'showcase-art': !opening,
        'showcase-art-content': android,
      }"
      data-motion-surface
      :data-handset-only="handsetOnly || undefined"
      :role="artworkLabel ? 'img' : undefined"
      :aria-label="artworkLabel"
      :aria-hidden="(android && !compact && !overview) || undefined"
    >
      <FilmArtwork :scene :progress="frame" :compact :overview />
    </div>
    <div class="guide-strip" :class="{ 'guide-opening': opening }" aria-label="功能讲解">
      <ol role="list" class="guide-track">
        <li
          v-for="(item, i) in guide[scene]"
          :key="item.key"
          :aria-current="shot.visible && i === shot.index ? 'step' : undefined"
          :data-past="frame === 1 || i < shot.index"
        >
          <span class="sr-only">{{ item.label }}：{{ item.hint }}</span>
        </li>
      </ol>
      <div class="guide-copy" aria-hidden="true">
        <div
          v-for="(item, i) in guide[scene]"
          :key="item.key"
          :class="{ 'guide-current': frame < 1 && shot.index === i }"
        >
          <strong>{{ item.label }}</strong
          ><span>{{ item.hint }}</span>
        </div>
        <div class="guide-summary" :class="{ 'guide-current': frame === 1 }">
          <strong>{{ opening ? '连接看板' : caption }}</strong
          ><span v-if="opening"
            >{{ carrier.values[0] }} · RSRP {{ carrier.rf[0] }} dBm · SINR
            {{ carrier.rf[2] }} dB</span
          ><span v-else>示例数据</span>
        </div>
      </div>
    </div>
    <figcaption v-if="opening" class="showcase-opening-caption">
      <span class="showcase-version"
        >Android <span translate="no">3.7.2-R-Beta</span> <span>预览 · 示例数据</span></span
      >
    </figcaption>
    <figcaption v-else-if="scene === 'lock' && compact" class="lock-caption">
      <span :data-confirmed="frame >= beats.androidReadback">
        <SiteIcon :name="frame >= beats.androidReadback ? 'check' : 'lock'" :size="18" />
        {{ lockStep }}
      </span>
      <span>示例数据</span>
    </figcaption>
  </figure>
</template>
