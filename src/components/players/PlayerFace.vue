<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

// A cartoon face for the Player Card (Jeff, Dec 14), drawn with faces.js. Nothing is saved: the
// face is generated from a seed taken from the player's id, so the same player always looks the
// same (faces.js is pinned in package.json; a new version could change every face). Every skin
// tone is equally likely. The jersey wears the team's colors. faces.js loads the first time a
// face is shown, so it costs nothing at startup.

const props = defineProps<{ playerId: string; colors: { primary: string; accent: string } }>()
const box = ref<HTMLDivElement | null>(null)

/** Stable 32-bit hash of a string. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** mulberry32: a small seeded generator standing in for Math.random while faces.js draws. */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let token = 0
async function draw() {
  const el = box.value
  if (!el) return
  const mine = ++token
  const { generate, display, races } = await import('facesjs').then((m) => ({ ...m, races: ['white', 'black', 'brown', 'asian'] as const }))
  if (mine !== token || !box.value) return
  const random = seeded(hash(props.playerId))
  const original = Math.random
  Math.random = random
  let face
  try {
    face = generate(
      {
        jersey: { id: 'football' },
        accessories: { id: 'none' },
        glasses: { id: 'none' },
        teamColors: [props.colors.primary, props.colors.accent, '#ffffff'],
      },
      { gender: 'male', race: races[Math.floor(random() * races.length)] },
    )
  } finally {
    Math.random = original
  }
  el.innerHTML = ''
  display(el, face)
}

onMounted(draw)
watch(() => [props.playerId, props.colors.primary, props.colors.accent], draw)
</script>

<template>
  <div ref="box" class="face" aria-hidden="true" />
</template>

<style scoped>
.face { width: 100%; aspect-ratio: 2 / 3; background: transparent; overflow: hidden; }
.face :deep(svg) { width: 100%; height: 100%; display: block; }
</style>
