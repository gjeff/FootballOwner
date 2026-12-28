<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import PlayerFace from './PlayerFace.vue'
import { useGameStore } from '@/stores/game'
import { NAME_LENGTH } from '@/data/playerNames'
import { cleanName } from '@/engine/players/edit'
import { dropLayer, raiseLayer } from '@/utils/layers'
import { playerFace, SKIN_TONES } from '@/utils/playerFace'
import type { NewsItem } from '@/types/events'
import type { Player, PlayerLook } from '@/types/people'

// Edit Player (Jeff, Dec 28): his name, and his drawn face: a whole new one, or just the hair, the
// skin tone or the features, each with a way back to the last one. Nothing is kept until Save. A new
// name makes the news, shown here once it's saved.

const props = defineProps<{ open: boolean; player: Player; colors: { primary: string; accent: string } }>()
const emit = defineEmits<{ close: [] }>()
const game = useGameStore()

const first = ref('')
const last = ref('')
const look = ref<PlayerLook>({})
const story = ref<NewsItem | null>(null)
const layer = ref(0)
/** What was changed on each whole face he has looked at, so going back finds it as he left it. */
let tried: Record<number, PlayerLook> = {}

watch(() => props.open, (open) => {
  if (!open) return dropLayer('edit-player')
  layer.value = raiseLayer('edit-player', () => emit('close'))
  first.value = props.player.firstName
  last.value = props.player.lastName
  look.value = { ...props.player.look }
  story.value = null
  tried = {}
}, { immediate: true })
onBeforeUnmount(() => dropLayer('edit-player'))

const valid = computed(() => !!cleanName(first.value, 'first') && !!cleanName(last.value, 'last'))
const changed = computed(() => Object.values(look.value).some(Boolean))

type Part = 'face' | 'hair' | 'skin' | 'features'
const PARTS: { id: Part; label: string }[] = [
  { id: 'face', label: 'New Face' },
  { id: 'hair', label: 'Hair' },
  { id: 'skin', label: 'Skin Tone' },
  { id: 'features', label: 'Face' },
]
/** Skin tones go round; everything else goes back as far as the first one. */
const canGoBack = (part: Part) => part === 'skin' || !!look.value[part]

async function step(part: Part, by: 1 | -1) {
  if (part === 'skin') {
    // From the tone he has now, the next one darker or lighter.
    const now = look.value.skin ?? (await playerFace(props.player.id, look.value)).body.color
    const i = SKIN_TONES.findIndex((t) => t.color === now)
    look.value = { ...look.value, skin: SKIN_TONES[(i + by + SKIN_TONES.length) % SKIN_TONES.length]!.color }
    return
  }
  const n = Math.max(0, (look.value[part] ?? 0) + by)
  if (part !== 'face') look.value = { ...look.value, [part]: n }
  else {
    tried[look.value.face ?? 0] = look.value
    look.value = tried[n] ?? { face: n }
  }
}

async function save() {
  story.value = await game.editPlayer(props.player.id, { firstName: first.value, lastName: last.value, look: look.value })
  if (!story.value) emit('close')
}
</script>

<template>
  <PixelDialog :open="open" :title="story ? 'In the news' : 'Edit Player'" :layer="layer" @close="emit('close')">
    <template v-if="story">
      <p class="headline">{{ story.headline }}</p>
      <p class="text">{{ story.description }}</p>
    </template>
    <template v-else>
      <div class="picture">
        <PlayerFace :player-id="player.id" :colors="colors" :look="look" />
        <div class="parts">
          <div v-for="p in PARTS" :key="p.id" class="part" role="group" :aria-label="p.label">
            <button type="button" class="btn small" :aria-label="`Last ${p.label}`" :disabled="!canGoBack(p.id)" @click="step(p.id, -1)">◀</button>
            <span>{{ p.label }}</span>
            <button type="button" class="btn small" :aria-label="`Next ${p.label}`" @click="step(p.id, 1)">▶</button>
          </div>
          <button type="button" class="btn small" :disabled="!changed" @click="look = {}">Original</button>
        </div>
      </div>
      <label>First name
        <input v-model="first" class="text-input" type="text" :maxlength="NAME_LENGTH.first" autocomplete="off" />
      </label>
      <label>Last name
        <input v-model="last" class="text-input" type="text" :maxlength="NAME_LENGTH.last" autocomplete="off" />
      </label>
      <p class="hint">Only his name and picture change, not how he plays.</p>
    </template>
    <template #footer>
      <button v-if="story" class="btn primary" @click="emit('close')">Close</button>
      <template v-else>
        <button class="btn" @click="emit('close')">Cancel</button>
        <button class="btn primary" :disabled="!valid || game.busy" @click="save">Save</button>
      </template>
    </template>
  </PixelDialog>
</template>

<style scoped>
.picture { display: grid; grid-template-columns: 110px 1fr; gap: 14px; align-items: center; }
.parts { display: grid; gap: 6px; }
.part { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 6px; font-size: 12px; text-align: center; }
.hint { margin: 0; font-size: 12px; opacity: 0.8; }
.headline { margin: 0; color: var(--accent); font-weight: bold; line-height: 1.3; }
.text { margin: 0; font-size: 13px; line-height: 1.5; }
</style>
