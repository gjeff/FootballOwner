<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { NEWS_UI } from '@/data/news'
import type { NewsItem } from '@/types/events'

// The News Ticker (Events & News §24.8-§24.10): one line at the bottom of the game shell.
// Headlines cross one after another, Breaking News first. Each comes back no sooner than
// NEWS_UI.tickerRepeatSeconds after it last started across, and crosses at most
// NEWS_UI.tickerMaxShows times, so a quiet year leaves the ticker empty rather than repeating
// one story. The lane and the counts live at module level: changing screens doesn't restart them.

const emit = defineEmits<{ open: [item: NewsItem] }>()
const game = useGameStore()

interface Slot { uid: number; item: NewsItem; x: number; width: number }
const shared = {
  lane: [] as Slot[],
  shown: new Map<string, { times: number; last: number }>(),
  pointer: 0,
  key: '',
  uid: 0,
  game: '',
}

// Story ids repeat between games: a different game starts the ticker over.
if (shared.game !== (game.state?.id ?? '')) {
  shared.game = game.state?.id ?? ''
  shared.lane = []
  shared.shown.clear()
  shared.pointer = 0
}

/** Order of preference: Breaking headlines first, then one after every few normal ones. */
const sequence = computed(() => {
  const { breaking, normal } = game.ticker
  if (!breaking.length) return normal
  const out: NewsItem[] = []
  let b = 0
  const every = NEWS_UI.normalBetweenBreaking
  const rounds = Math.max(1, Math.ceil(normal.length / every), breaking.length)
  for (let r = 0; r < rounds; r++) {
    out.push(breaking[b++ % breaking.length]!)
    out.push(...normal.slice(r * every, r * every + every))
  }
  return out
})

// New Breaking News goes next.
watch(
  () => game.ticker.breaking.map((n) => n.id).join(','),
  (key) => {
    if (key && key !== shared.key) shared.pointer = 0
    shared.key = key
  },
  { immediate: true },
)

const eligible = (item: NewsItem, now: number) => {
  const s = shared.shown.get(item.id)
  if (!s) return true
  return s.times < NEWS_UI.tickerMaxShows && now - s.last >= NEWS_UI.tickerRepeatSeconds * 1000
}

/** The next headline allowed to cross, in rotation, or null if none may right now. */
function nextItem(now: number): NewsItem | null {
  const list = sequence.value
  for (let i = 0; i < list.length; i++) {
    const at = (shared.pointer + i) % list.length
    const item = list[at]!
    if (shared.lane.some((s) => s.item.id === item.id) || !eligible(item, now)) continue
    shared.pointer = at + 1
    const s = shared.shown.get(item.id)
    shared.shown.set(item.id, { times: (s?.times ?? 0) + 1, last: now })
    return item
  }
  return null
}

const bar = ref<HTMLElement | null>(null)
const elements = new Map<number, HTMLElement>()
const lane = ref<Slot[]>([...shared.lane])
let frame = 0
let lastFrame = 0

function tick(now: number) {
  const dt = lastFrame ? (now - lastFrame) / 1000 : 0
  lastFrame = now
  const width = bar.value?.clientWidth ?? 0
  if (width > 0) {
    for (const s of shared.lane) {
      if (!s.width) s.width = elements.get(s.uid)?.offsetWidth ?? 0
      s.x -= NEWS_UI.tickerSpeed * dt
    }
    shared.lane = shared.lane.filter((s) => !s.width || s.x + s.width > 0)
    // Start the next headline once the last one has fully entered, with a gap.
    const last = shared.lane[shared.lane.length - 1]
    const room = !last || (last.width > 0 && last.x + last.width + NEWS_UI.tickerGap <= width)
    if (room) {
      const item = nextItem(performance.now())
      if (item) shared.lane.push({ uid: shared.uid++, item, x: last ? Math.max(width, last.x + last.width + NEWS_UI.tickerGap) : width, width: 0 })
    }
    lane.value = [...shared.lane]
  }
  frame = requestAnimationFrame(tick)
}

function track(uid: number, el: unknown) {
  if (el instanceof HTMLElement) elements.set(uid, el)
  else elements.delete(uid)
}

onMounted(() => (frame = requestAnimationFrame(tick)))
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <footer ref="bar" class="ticker" aria-label="News">
    <button
      v-for="slot in lane"
      :key="slot.uid"
      :ref="(el) => track(slot.uid, el)"
      class="headline"
      :class="slot.item.tone"
      :style="{ transform: `translateX(${slot.x}px)` }"
      @click="emit('open', slot.item)"
    >
      <span v-if="slot.item.display === 'breaking' && game.ticker.breaking.includes(slot.item)" class="breaking">BREAKING NEWS</span>
      {{ slot.item.headline }}
      <span class="dot">•</span>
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
.headline {
  position: absolute;
  left: 0;
  top: 0;
  height: var(--ticker-height);
  white-space: nowrap;
  background: none;
  border: 0;
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  padding: 0;
  cursor: pointer;
  will-change: transform;
}
.breaking { color: #fff; background: var(--bad); padding: 1px 4px; margin-right: 6px; font-weight: bold; }
.dot { margin-left: 12px; opacity: 0.6; }
/* Draft 14: gameplay developments accented, real-life informational news subdued. Provisional look. */
.development { color: var(--accent); }
.info { opacity: 0.6; }
</style>
