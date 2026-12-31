<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import leftTriangle from '@/assets/images/leftTriangle.png'
import rightTriangle from '@/assets/images/rightTriangle.png'
import type { ScreenAction } from '@/types/ui'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import NewsTicker from '@/components/news/NewsTicker.vue'
import NewsDialog from '@/components/news/NewsDialog.vue'
import { useGameStore } from '@/stores/game'
import type { NewsItem } from '@/types/events'

// The standard game screen frame: banner (yellow title, optional white subtitle), optional
// circular nav row, content, an optional advance bar, and (with a game loaded) the News Ticker.

const props = withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    showNav?: boolean
    navTitle?: string
    advanceLabel?: string
    showLeftArrow?: boolean
    showRightArrow?: boolean
    menuActions?: ScreenAction[]
    /** Keep news dialogs waiting: they would give away the game being watched. */
    holdDialogs?: boolean
    /** On a phone held sideways, the panels run in two columns (landscape.css). */
    columns?: boolean
  }>(),
  {
    showNav: false,
    navTitle: '',
    showLeftArrow: false,
    showRightArrow: false,
    menuActions: () => [],
    holdDialogs: false,
  },
)

const emit = defineEmits<{
  previous: []
  next: []
  menuAction: [action: string]
  advance: []
}>()

const showMenu = ref(false)
// Tapping anywhere outside the open menu closes it (Jeff, Dec 13).
const menuBox = ref<HTMLElement | null>(null)
function closeOutside(e: PointerEvent) {
  if (menuBox.value && !menuBox.value.contains(e.target as Node)) showMenu.value = false
}
watch(showMenu, (open) => {
  if (open) document.addEventListener('pointerdown', closeOutside, true)
  else document.removeEventListener('pointerdown', closeOutside, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', closeOutside, true))

// Swiping does what the nav arrows do, like turning a page: swipe left (finger moves right to
// left) for the next screen, swipe right for the previous.
// The frame fills the screen height (min-height below) so a swipe on empty space counts too. A touch that starts in something that
// moves sideways itself (a slider, an input, a panel that scrolls horizontally) is left alone.
const SWIPE_MIN = 60 // px of horizontal travel
const root = ref<HTMLElement>()
let touchStart: { x: number; y: number } | null = null
function handlesSideways(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== root.value; el = el.parentElement) {
    if (el.matches('input, select, textarea, [data-no-swipe]')) return true
    const overflowX = getComputedStyle(el).overflowX
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth) return true
  }
  return false
}
function onTouchStart(e: TouchEvent) {
  const t = e.touches[0]
  touchStart = props.showNav && e.touches.length === 1 && t && !handlesSideways(e.target) ? { x: t.clientX, y: t.clientY } : null
}
function onTouchEnd(e: TouchEvent) {
  const t = e.changedTouches[0]
  const s = touchStart
  touchStart = null
  if (!s || !t) return
  const dx = t.clientX - s.x
  const dy = t.clientY - s.y
  // Mostly sideways, so a vertical scroll that drifts a little never changes screens.
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < 2 * Math.abs(dy)) return
  if (dx < 0 && props.showRightArrow) emit('next')
  else if (dx > 0 && props.showLeftArrow) emit('previous')
}

function handleMenuAction(action: string) {
  showMenu.value = false
  emit('menuAction', action)
}

// The shell owns the News Ticker and the news dialogs (Events & News §24.17). A queued modal
// event shows first; a headline the player taps shows on top of nothing else.
const game = useGameStore()
const opened = ref<NewsItem | null>(null)
const pending = computed(() => (props.holdDialogs ? null : game.pendingDialog))
const dialogItem = computed(() => pending.value ?? opened.value)
// Reading a story takes it off the ticker, so Previous and Next go by the ticker as it was when the
// first one was tapped (Jeff, Dec 30: the headline often changes just as you tap it).
const reel = ref<NewsItem[]>([])
function openStory(item: NewsItem) {
  reel.value = [...game.ticker]
  show(item)
}
function show(item: NewsItem) {
  opened.value = item
  void game.readNews(item.id)
}
function turn(by: 1 | -1) {
  const n = reel.value.length
  const i = reel.value.findIndex((x) => x.id === opened.value?.id)
  if (n) show(reel.value[(i + by + n) % n]!)
}
function closeNews() {
  if (pending.value) void game.acknowledgeNews(pending.value.id)
  else opened.value = null
}

const confirmOpen = ref(false)

function onAdvance() {
  confirmOpen.value = false
  emit('advance')
}
</script>

<template>
  <main
    ref="root"
    class="screen"
    :class="{ 'no-ticker': !$slots.bar && (!game.isLoaded || !game.ticker.length) }"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
    @touchcancel="touchStart = null"
  >
    <!-- Banner and nav row stick to the top of the screen once scrolled there -->
    <div class="top-bar">
    <div class="top-bar-bg page-bg" aria-hidden="true" />
    <!-- Always-displayed banner -->
    <header class="panel subHeading">
      <div class="titles">
        <h2>{{ title }}</h2>
        <span v-if="subtitle" class="subtitle">{{ subtitle }}</span>
      </div>

      <div class="header-actions">
        <div v-if="menuActions.length" ref="menuBox" class="menu-container">
          <button class="menu-trigger" aria-label="More options" @click="showMenu = !showMenu">⋮</button>

          <ul v-if="showMenu" class="context-menu">
            <li v-for="item in menuActions" :key="item.action">
              <button @click="handleMenuAction(item.action)">{{ item.label }}</button>
            </li>
          </ul>
        </div>
      </div>
    </header>

    <!-- Optional navigation row -->
    <div v-if="showNav" class="panel-nav-row">
      <button v-if="showLeftArrow" class="arrow-btn" aria-label="Previous screen" @click="emit('previous')">
        <img :src="leftTriangle" alt="" />
      </button>

      <section class="panel panel-nav-row-title">
        <span>{{ navTitle }}</span>
      </section>

      <button v-if="showRightArrow" class="arrow-btn" aria-label="Next screen" @click="emit('next')">
        <img :src="rightTriangle" alt="" />
      </button>
    </div>
    </div>

    <section class="main-content" :class="{ columns }">
      <slot />
    </section>

    <div v-if="advanceLabel" class="advance-bar">
      <button class="btn primary advance-btn" @click="confirmOpen = true">{{ advanceLabel }}</button>
    </div>

    <PixelDialog :open="confirmOpen" title="Advance?" @close="confirmOpen = false">
      <p>{{ advanceLabel }}? You can't return to this phase.</p>
      <template #footer>
        <button class="btn" @click="confirmOpen = false">Not yet</button>
        <button class="btn primary" @click="onAdvance">Advance</button>
      </template>
    </PixelDialog>

    <!-- A screen can put its own bar where the ticker goes (the Team Settings walkthrough) -->
    <footer v-if="$slots.bar" class="bottom-bar"><slot name="bar" /></footer>
    <template v-if="game.isLoaded">
      <NewsTicker v-if="!$slots.bar && game.ticker.length" :stories="game.ticker" :paused="!!dialogItem" @open="openStory" />
      <NewsDialog
        :item="dialogItem"
        :open="!!dialogItem && !confirmOpen"
        :acknowledge="!!pending"
        :show-next="!pending && reel.length > 1"
        @close="closeNews"
        @next="turn(1)"
        @previous="turn(-1)"
      />
    </template>
  </main>
</template>

<style scoped>
.screen {
  --ticker-height: 66px;
  /* Fill the screen so a swipe on empty space below short content still counts. The frame is
     a grid: without align-content its rows would stretch to share the extra height. */
  min-height: 100%;
  align-content: start;
  /* Room for the ticker, which is fixed to the bottom and never covers content. */
  padding-bottom: calc(var(--ticker-height) + 8px + env(safe-area-inset-bottom, 0px));
}
/* With nothing to show, the ticker gives its space back. */
.screen.no-ticker { --ticker-height: 0px; }
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  box-sizing: content-box;
  height: var(--ticker-height);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: var(--panel);
  border-top: 2px solid var(--accent);
  z-index: 5;
}
/* Scrolls up with the page, then sticks at the very top of the physical screen. */
.top-bar {
  position: sticky;
  top: 0;
  z-index: 6; /* above the news ticker (5), below dialogs (10) */
  display: grid;
  gap: 12px;
  /* 8px of backdrop below the nav row, taken back out so the resting layout doesn't change */
  margin-bottom: -8px;
  padding-bottom: 8px;
}
/* Backdrop that hides content scrolling under the bar. It is the page background itself
   (fixed to the screen, see .page-bg in base.css) clipped to the bar's box, so it lines up
   exactly with the background around it and the bar never looks like a separate band. */
.top-bar-bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  clip-path: inset(0);
}
.main-content {
  display: grid;
  /* minmax(0, ...) caps the column at the screen width. Without it, one wide child (a table)
     stretches every panel and the whole page scrolls sideways. Wide content scrolls in place. */
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.titles h2 { margin: 0; }
.subtitle { display: block; margin-top: 4px; opacity: 0.8; }
.advance-bar {
  position: sticky;
  bottom: calc(var(--ticker-height) + env(safe-area-inset-bottom, 0px));
  padding-top: 8px;
  background: linear-gradient(transparent, var(--bg) 40%);
}
.advance-btn { width: 100%; color: var(--accent); }
</style>
