<script setup lang="ts">
import { ref } from 'vue'
import leftTriangle from '@/assets/images/leftTriangle.png'
import rightTriangle from '@/assets/images/rightTriangle.png'
import type { ScreenAction } from '@/types/ui'
import PixelDialog from '@/components/ui/PixelDialog.vue'

// The standard game screen frame: banner (yellow title, optional white subtitle), optional
// circular nav row, content, and an optional advance bar. The News Ticker comes back here
// with the Events port; the advance controls get reworked with the advancement engine.

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    showNav?: boolean
    navTitle?: string
    advanceLabel?: string
    showLeftArrow?: boolean
    showRightArrow?: boolean
    menuActions?: ScreenAction[]
  }>(),
  {
    showNav: false,
    navTitle: '',
    showLeftArrow: false,
    showRightArrow: false,
    menuActions: () => [],
  },
)

const emit = defineEmits<{
  previous: []
  next: []
  menuAction: [action: string]
  advance: []
}>()

const showMenu = ref(false)

function handleMenuAction(action: string) {
  showMenu.value = false
  emit('menuAction', action)
}

const confirmOpen = ref(false)

function onAdvance() {
  confirmOpen.value = false
  emit('advance')
}
</script>

<template>
  <main class="screen">
    <!-- Always-displayed banner -->
    <header class="panel subHeading">
      <div class="titles">
        <h2>{{ title }}</h2>
        <span v-if="subtitle" class="subtitle">{{ subtitle }}</span>
      </div>

      <div class="header-actions">
        <div v-if="menuActions.length" class="menu-container">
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

    <section class="main-content">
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
  </main>
</template>

<style scoped>
.screen {
  /* Set to the ticker's height once the News Ticker is back in the shell. */
  --ticker-height: 0px;
  padding-bottom: calc(var(--ticker-height) + 8px + env(safe-area-inset-bottom, 0px));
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
