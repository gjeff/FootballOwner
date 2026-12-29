<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { coachFace, COACH_JACKET } from '@/utils/playerFace'

// A coach's or general manager's drawn face (Jeff, Dec 29): older than the players', and in a
// jacket and tie in his team's color instead of a jersey.
const props = defineProps<{ personId: string; age: number; colors: { primary: string; accent: string } }>()
const box = ref<HTMLDivElement | null>(null)

let token = 0
async function draw() {
  const mine = ++token
  const [{ display, svgs }, face] = await Promise.all([import('facesjs'), coachFace(props.personId, props.age)])
  if (mine !== token || !box.value) return
  // faces.js has no suit: ours is added to its drawings under a name of its own.
  Object.assign(svgs.jersey, { 'coach-jacket': COACH_JACKET })
  box.value.innerHTML = ''
  display(box.value, { ...face, teamColors: [props.colors.primary, props.colors.accent, '#ffffff'] })
}
onMounted(draw)
watch(() => [props.personId, props.age, props.colors.primary, props.colors.accent], draw)
</script>

<template>
  <div ref="box" class="coach-face" aria-hidden="true" />
</template>

<style scoped>
.coach-face { width: 100%; aspect-ratio: 2 / 3; overflow: hidden; }
.coach-face :deep(svg) { width: 100%; height: 100%; display: block; }
</style>
