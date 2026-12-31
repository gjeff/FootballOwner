<script setup lang="ts">
import { computed, ref } from 'vue'
import UsMap from '@/components/league/UsMap.vue'
import { useGameStore } from '@/stores/game'
import { nationNow } from '@/engine/relocation/review'
import { mapDots, type MapMarker } from '@/engine/relocation/map'

// The map a club's city is picked on, with the layers to lay over it and the key (Jeff, Dec 31).
// Shared by Relocation and Expansion.

defineProps<{ markers: MapMarker[]; home: string; suggested?: string | null }>()
const emit = defineEmits<{ pick: [id: string] }>()
const suggesting = defineModel<boolean>('suggesting', { default: true })
const game = useGameStore()

type Layer = 'people' | 'football'
const layer = ref<Layer | null>('people')
const toggle = (l: Layer) => (layer.value = layer.value === l ? null : l)
const nation = computed(() => nationNow(game.game))
const dots = computed(() => mapDots(game.game))
const map = ref<InstanceType<typeof UsMap> | null>(null)
defineExpose({ show: (id: string) => map.value?.show(id) })
</script>

<template>
  <div class="top">
    <slot />
    <div class="layers" role="group" aria-label="Show on the map">
      <button class="chip" :class="{ active: layer === 'people' }" :aria-pressed="layer === 'people'" @click="toggle('people')">People</button>
      <button class="chip" :class="{ active: layer === 'football' }" :aria-pressed="layer === 'football'" @click="toggle('football')">Football Fans</button>
      <button v-if="!game.game.options.standardCities" class="chip" :class="{ active: suggesting }" :aria-pressed="suggesting" @click="suggesting = !suggesting">Suggestions</button>
    </div>
  </div>

  <section class="panel map">
    <UsMap ref="map" :dots="dots" :markers="markers" :layer="layer" :nation="nation" @pick="(id: string) => emit('pick', id)" />
    <p v-if="layer === 'people'" class="key">Size: how many people. Last 10 years: <i class="fall" /> shrinking <i class="even" /> average <i class="rise" /> booming</p>
    <p v-else-if="layer === 'football'" class="key">Size: how many football fans. Interest: <i class="cold" /> low <i class="keen" /> high</p>
    <p class="key">
      <template v-if="home"><i class="dot home" /> {{ home }} </template><i class="dot club" /> {{ home ? 'Other clubs' : 'Clubs' }} <template v-if="suggested"><i class="dot suggest" /> {{ suggested }}</template>
    </p>
  </section>
</template>

<style scoped>
.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.layers { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { min-height: 32px; padding: 4px 10px; border: 1px solid var(--panel-light); background: var(--panel); color: var(--ink); font: inherit; font-size: 12px; cursor: pointer; }
.chip.active { border-color: var(--accent); color: var(--accent); }
.map { padding: 6px; }
@media (orientation: landscape) and (max-height: 560px) {
  .map { position: sticky; top: 52px; grid-row: 1 / 3; }
  .top { gap: 4px; }
  .layers { gap: 4px; }
  .chip.chip { padding: 4px 6px; font-size: 11px; }
  .key.key { margin-top: 3px; line-height: 1.3; font-size: 10px; letter-spacing: -0.2px; }
}
.key { margin: 6px 2px 0; font-size: 11px; opacity: 0.9; line-height: 1.6; }
.key i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin: 0 2px 0 6px; vertical-align: -1px; }
.fall { background: rgb(90, 150, 235); }
.even { background: rgb(150, 150, 140); }
.rise { background: rgb(255, 150, 45); }
.cold { background: rgb(105, 110, 105); }
.keen { background: rgb(95, 230, 105); }
.key .home { background: #ffcd4a; }
.key .club { background: #c3c7c2; }
.key .suggest { background: #4bd3f2; }
</style>
