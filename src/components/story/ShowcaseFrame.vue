<script setup lang="ts">
import { computed, type Ref } from 'vue'
import FilmArtwork from './FilmArtwork.vue'
import ShowcaseCue from './ShowcaseCue.vue'
import { usesCompactHandset, type SceneId } from './film'
import { carrierReadings, showcaseCarrier } from './data'
import { beats } from './tour'
import { ease, span } from './quality'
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
const opening = computed(() => props.scene === 'connect')
const focusReadings = carrierReadings.filter(({ metric }) => metric !== 'RSRQ')
const carrier = computed(() => showcaseCarrier(frame.value))
const readingOffset = computed(() =>
  frame.value < beats.carrierChange
    ? 0
    : 1 - ease(span(frame.value, beats.carrierChange, beats.carrierChange + 0.08))
)
const lockStep = computed(() => {
  if (frame.value >= beats.androidReadback) return `设备回读：辅小区 ${handsetLockNr.band}`
  if (frame.value >= beats.androidApply) return '正在回读设备配置…'
  if (frame.value >= beats.androidBand) return `已选择 ${handsetLockNr.band}`
  if (frame.value >= beats.androidRole) return '选择辅小区频段'
  return '主辅小区频段'
})
const android = computed(() => !opening.value && !props.scene.startsWith('desktop-'))
const handsetOnly = computed(() => props.compact && usesCompactHandset(props.scene))
const artworkLabel = computed(() => {
  if (opening.value)
    return 'Android 连接页在主载波和辅载波之间切换。频段、当前小区和射频读数随载波更新。'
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
    <ShowcaseCue
      v-if="!compact"
      :class="{ 'sr-only': opening || overview }"
      :scene
      :progress="frame"
    />
    <figcaption v-if="opening" class="showcase-opening-caption">
      <span
        v-if="compact"
        class="showcase-carrier-caption"
        :data-source="carrier.type"
        :style="{ '--reading-offset': readingOffset }"
      >
        <span>
          <span>{{ carrier.type === 'P' ? '主载波' : '辅载波' }}</span>
          <b>{{ carrier.values[0] }}</b>
        </span>
        <span v-for="item in focusReadings" :key="item.metric">
          <span>{{ item.metric }}</span>
          <b
            >{{ item.values[carrier.type === 'P' ? 0 : 1] }} <small>{{ item.unit }}</small></b
          >
        </span>
      </span>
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
    <figcaption v-else-if="compact" class="showcase-compact-caption">示例数据</figcaption>
    <figcaption v-else>
      <span>{{ caption }}</span
      ><span>示例数据</span>
    </figcaption>
  </figure>
</template>
