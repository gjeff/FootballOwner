<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NEWS_UI } from '@/data/news'
import { tickerLabel } from './labels'
import type { NewsItem } from '@/types/events'

// The News Ticker (Jeff, Dec 15): the outside world, one headline at a time, standing still.
// Opening a headline takes it off the ticker; MainScreen hides the bar when there are none.

const props = defineProps<{ stories: NewsItem[]; paused?: boolean }>()
const emit = defineEmits<{ open: [item: NewsItem] }>()

const at = ref(0)
const item = computed(() => props.stories[at.value % Math.max(1, props.stories.length)] ?? null)
// A new story goes first.
watch(() => props.stories[0]?.id, () => (at.value = 0))

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => {
    if (!props.paused && props.stories.length > 1) at.value = (at.value + 1) % props.stories.length
  }, NEWS_UI.tickerHoldSeconds * 1000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <footer v-if="item" class="ticker" aria-label="News">
    <button class="story" @click="emit('open', item)">
      <span class="top">
        <span class="label" :class="item.ticker">{{ tickerLabel(item) }}</span>
        <span v-if="stories.length > 1" class="count">{{ (at % stories.length) + 1 }} of {{ stories.length }}</span>
      </span>
      <span class="headline">{{ item.headline }}</span>
    </button>
  </footer>
</template>

<style scoped>
.ticker {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: var(--ticker-height);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  box-sizing: content-box;
  overflow: hidden;
  background: var(--panel);
  border-top: 2px solid var(--panel-light);
  z-index: 5;
}
.story {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 4px;
  width: 100%;
  max-width: 480px;
  height: 100%;
  margin: 0 auto;
  padding: 7px 12px 4px;
  background: none;
  border: 0;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; }
.label { padding: 1px 6px; font-weight: bold; color: var(--panel); background: #b9c6d6; }
.label.football { background: var(--accent); }
.label.changes { background: var(--good); }
.count { opacity: 0.7; }
/* Real headlines can be long: two lines, all of it in the story itself. */
.headline {
  font-size: 13px;
  line-height: 1.3;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
</style>
