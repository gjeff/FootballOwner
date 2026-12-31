<script setup lang="ts">
import { computed } from 'vue'
import type { TeamColors } from '@/types/game'
import type { TeamHistory } from '@/engine/season/teamHistory'

// The trophy case (Jeff, Dec 30): a cup for every championship, or a banner in the club's colors
// for a conference or division won. Newest first, since those are the ones he'll look for.
const props = defineProps<{ history: TeamHistory; colors: TeamColors }>()
const cups = computed(() => [...props.history.championships].reverse())
// Only the best prize of each year goes up (Jeff, Dec 30): the cup, else the conference, else the division.
const banners = computed(() => {
  const won = new Set(props.history.championships)
  const conferences = props.history.conferences.filter((b) => !won.has(b.year))
  for (const b of conferences) won.add(b.year)
  return [
    ...conferences.map((b) => ({ ...b, kind: 'conference' as const, title: /conference/i.test(b.name) ? b.name : `${b.name} Conference` })),
    ...props.history.divisions.filter((b) => !won.has(b.year)).map((b) => ({ ...b, kind: 'division' as const, title: /division/i.test(b.name) ? b.name : `${b.name} Division` })),
  ].sort((a, b) => b.year - a.year)
})
</script>

<template>
  <div class="case">
    <p v-if="!cups.length && !banners.length" class="empty">Nothing in the case yet. The first trophy is still out there.</p>
    <ul v-if="cups.length" class="shelf cups" aria-label="Championships">
      <li v-for="y in cups" :key="y">
        <svg viewBox="0 0 48 64" role="img" :aria-label="`League champions, ${y}`">
          <path d="M10 8 H4 V20 Q4 28 14 29" class="handle" />
          <path d="M38 8 H44 V20 Q44 28 34 29" class="handle" />
          <path d="M9 4 H39 V20 Q39 36 24 38 Q9 36 9 20 Z" class="gold" />
          <path d="M13 8 H17 V20 Q17 29 21 33 Q13 30 13 20 Z" class="shine" />
          <ellipse cx="26" cy="18" rx="8" ry="5" class="ball" transform="rotate(-25 26 18)" />
          <path d="M22.500 19.600 L29.500 16.400 M24.200 17.300 l1.200 2.600 M26.600 16.200 l1.200 2.600" class="lace" />
          <path d="M21 37 H27 V45 H33 V49 H15 V45 H21 Z" class="gold" />
          <rect x="11" y="49" width="26" height="12" class="base" />
          <text x="24" y="58" class="year">{{ y }}</text>
        </svg>
        <span>Champions</span>
      </li>
    </ul>
    <ul v-if="banners.length" class="shelf banners" aria-label="Banners">
      <li
        v-for="b in banners"
        :key="`${b.kind}-${b.year}`"
        :class="b.kind"
        :style="b.kind === 'conference' ? { '--cloth': colors.accent, '--trim': colors.primary } : { '--cloth': colors.primary, '--trim': colors.accent }"
      >
        <span class="cloth"><strong>{{ b.year }}</strong><span>{{ b.title }}</span><span>Champions</span></span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.case { display: grid; gap: 14px; }
.empty { margin: 0; font-size: 13px; opacity: 0.8; }
.shelf { list-style: none; margin: 0; padding: 0 4px; display: flex; flex-wrap: wrap; gap: 10px 12px; }
.cups { padding-bottom: 6px; border-bottom: 4px solid var(--panel-light); }
.cups li { display: grid; justify-items: center; gap: 2px; font-size: 11px; }
.cups svg { width: 60px; height: 80px; }
.gold { fill: #e8b53a; stroke: #8a5f10; stroke-width: 1.5; }
.shine { fill: #fff0b8; }
.handle { fill: none; stroke: #e8b53a; stroke-width: 3; }
.ball { fill: #7a4420; }
.lace { stroke: #fff; stroke-width: 1; fill: none; }
.base { fill: #3a2414; stroke: #8a5f10; stroke-width: 1; }
.year { fill: #ffe39a; font-size: 9px; font-weight: bold; text-anchor: middle; }
/* The cloth's colors can be anything, so its words sit on a dark strip of their own. */
.banners li { width: 88px; }
.cloth { display: grid; justify-items: center; align-content: start; gap: 2px; min-height: 92px; padding: 8px 4px 20px; background: linear-gradient(rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.55)) center 6px / calc(100% - 8px) 62px no-repeat, var(--cloth); border-top: 4px solid var(--trim); color: #fff; font-size: 10px; line-height: 1.2; text-align: center; clip-path: polygon(0 0, 100% 0, 100% 82%, 50% 100%, 0 82%); }
.cloth strong { font-size: 15px; }
</style>
