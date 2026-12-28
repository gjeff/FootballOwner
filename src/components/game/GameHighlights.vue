<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { HighlightTag, PlayRecord } from '@/engine/sim/types'
import { clockText, periodLabel } from '@/engine/sim/playback'

// Highlights (Engine §15): the engine's selected plays, revealed as the game reaches them, newest
// first. The title colour is relative to the owner's franchise (TitleStatus), the icon is semantic.

const props = defineProps<{
  items: { play: PlayRecord; tag: HighlightTag }[]
  periods: number
}>()

// The list grows to four highlights, then keeps that height and scrolls (Jeff, Dec 12). The
// height is measured once, when the fifth arrives, so it doesn't jump as newer ones push in.
const VISIBLE = 4
const list = ref<HTMLElement>()
const height = ref<number | null>(null)
watch(
  () => props.items.length,
  async (n) => {
    if (height.value !== null || n <= VISIBLE) return
    await nextTick()
    const el = list.value
    const fourth = el?.children[VISIBLE - 1] as HTMLElement | undefined
    if (el && fourth) height.value = fourth.getBoundingClientRect().bottom - el.getBoundingClientRect().top
  },
  { immediate: true },
)

const ICONS: Record<HighlightTag['icon'], string> = {
  touchdown: '◆', fieldGoal: '▲', safety: '■', turnover: '⇄', bigPlay: '»', injury: '✚', stop: '⛉', leadChange: '⇅', catastrophe: '✖',
}
</script>

<template>
  <section class="panel">
    <h2>Highlights</h2>
    <slot />
    <p v-if="!items.length" class="empty">Nothing yet.</p>
    <ul v-else ref="list" class="list" :class="{ scrolls: height !== null }" :style="height !== null ? { height: `${height}px` } : undefined">
      <li v-for="h in [...items].reverse()" :key="h.play.index" :class="[h.tag.titleStatus.toLowerCase(), h.tag.icon]">
        <span class="icon" aria-hidden="true">{{ ICONS[h.tag.icon] }}</span>
        <span class="when">{{ periodLabel(periods, h.play.period) }} {{ clockText(h.play.clock) }}</span>
        <span class="text"><strong v-if="h.tag.title">{{ h.tag.title }}{{ /[!?.:]$/.test(h.tag.title) ? '' : ':' }}</strong>{{ h.tag.text }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.empty { margin: 0; font-size: 12px; opacity: 0.7; }
.list { list-style: none; margin: 0; padding: 0; display: grid; align-content: start; gap: 6px; font-size: 12px; }
.list.scrolls { overflow-y: auto; padding-right: 4px; }
strong { margin-right: 0.35em; }
.list li { display: grid; grid-template-columns: 14px auto 1fr; gap: 6px; align-items: baseline; }
.when { opacity: 0.6; white-space: nowrap; font-size: 11px; }
.green .icon, .green strong { color: var(--good); }
.red .icon, .red strong { color: var(--bad); }
/* Plays that went the other team's way take its colour; injuries keep red/yellow by severity. */
.red:not(.injury):not(.catastrophe) .icon, .red:not(.injury):not(.catastrophe) strong { color: var(--team-other, var(--bad)); }
.yellow .icon, .yellow strong { color: var(--accent); }
.neutral .icon { opacity: 0.7; }
/* The injury cross is always red; the title colour shows the severity. */
li.injury .icon { color: var(--bad); }
</style>
