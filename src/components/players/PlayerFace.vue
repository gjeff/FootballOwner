<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { PlayerLook } from '@/types/people'
import { playerFace } from '@/utils/playerFace'

// A cartoon face for the Player Card (Jeff, Dec 14), drawn with faces.js in his team's colors.
// faces.js loads the first time a face is shown, so it costs nothing at startup.

const props = defineProps<{ playerId: string; colors: { primary: string; accent: string }; /** What the owner changed (Edit Player). */ look?: PlayerLook }>()
const box = ref<HTMLDivElement | null>(null)

let token = 0
async function draw() {
  const mine = ++token
  const [{ display }, face] = await Promise.all([import('facesjs'), playerFace(props.playerId, props.look)])
  if (mine !== token || !box.value) return
  box.value.innerHTML = ''
  display(box.value, { ...face, teamColors: [props.colors.primary, props.colors.accent, '#ffffff'] })
}

onMounted(draw)
watch(() => [props.playerId, props.colors.primary, props.colors.accent, props.look?.face, props.look?.hair, props.look?.skin, props.look?.features], draw)
</script>

<template>
  <div ref="box" class="face" aria-hidden="true" />
</template>

<style scoped>
.face { width: 100%; aspect-ratio: 2 / 3; background: transparent; overflow: hidden; }
.face :deep(svg) { width: 100%; height: 100%; display: block; }
</style>
