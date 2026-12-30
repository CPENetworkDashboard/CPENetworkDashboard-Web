<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AndroidShowcase from '@/components/AndroidShowcase.vue'
import AppleTeaser from '@/components/AppleTeaser.vue'
import StartHere from '@/components/StartHere.vue'
import CarrierStudy from '@/components/story/CarrierStudy.vue'
import SiteIcon from '@/components/SiteIcon.vue'
</script>

<template>
  <div class="overview">
    <AndroidShowcase home>
      <template #after-hero>
        <StartHere />
        <slot name="privacy" />
        <CarrierStudy />
      </template>
    </AndroidShowcase>
    <section class="home-next content-width" aria-labelledby="home-next-title">
      <svg class="home-signal" aria-hidden="true" viewBox="0 0 600 240" preserveAspectRatio="none">
        <defs>
          <linearGradient id="signal-edge">
            <stop stop-color="#69a2ff" stop-opacity="0" />
            <stop offset=".34" stop-color="#77b7ff" />
            <stop offset=".66" stop-color="#6ce1ce" />
            <stop offset="1" stop-color="#6ce1ce" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g stroke="url(#signal-edge)" fill="none">
          <path
            v-for="n in 28"
            :key="n"
            :d="
              'M0 ' +
              (98 + n * 3) +
              ' C230 ' +
              (360 - n * 12) +
              ' 360 ' +
              (-115 + n * 11) +
              ' 600 ' +
              (45 + n * 4)
            "
          />
        </g>
      </svg>
      <div class="home-next-copy">
        <h2 id="home-next-title">开始使用 CPE加加</h2>
        <p class="home-next-intro">Android、macOS 和 Windows</p>
      </div>
      <div class="home-next-links">
        <RouterLink class="showcase-download" to="/download"
          ><SiteIcon name="download" :size="18" />下载 CPE加加</RouterLink
        >
        <RouterLink
          class="home-next-more"
          :to="{ path: '/download', hash: '#first-connection-title' }"
          >初次使用</RouterLink
        >
        <RouterLink class="home-next-more" to="/product">查看完整功能</RouterLink>
      </div>
      <AppleTeaser />
    </section>
  </div>
</template>
