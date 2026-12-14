<script setup lang="ts">
import { computed, ref } from 'vue'
import PixelDialog from './PixelDialog.vue'
import { TEAM_COLORS } from '@/data/teamNames'

// A color choice made in the app (Jeff, Dec 14). Android's own color dialog lost the chosen
// color and came back black, so the native <input type="color"> isn't used: team colors as
// presets, plus hue / saturation / brightness sliders that start from the current color.

const props = defineProps<{ modelValue: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const open = ref(false)
const h = ref(0)
const sat = ref(50)
const val = ref(50)

const PRESETS = [...new Set(TEAM_COLORS.flatMap((c) => [c.primary, c.accent]))]

function toHsv(hex: string) {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '808080', 16)
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  let hue = 0
  if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: Math.round(((hue * 60) + 360) % 360), s: Math.round(max ? (d / max) * 100 : 0), v: Math.round(max * 100) }
}
function toHex(hue: number, s: number, v: number) {
  const f = (k: number) => {
    const x = (k + hue / 60) % 6
    return (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(x, 4 - x, 1)))
  }
  return '#' + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')
}

const current = computed(() => toHex(h.value, sat.value, val.value))

function show() {
  const c = toHsv(props.modelValue)
  // Black or grey has no hue to keep: brightness starts mid-way so a slider move shows a color.
  ;[h.value, sat.value, val.value] = [c.h, c.s, c.v < 15 ? 50 : c.v]
  if (c.v < 15) sat.value = Math.max(sat.value, 50)
  open.value = true
}
function preset(hex: string) {
  const c = toHsv(hex)
  ;[h.value, sat.value, val.value] = [c.h, c.s, c.v]
}
function done() {
  emit('update:modelValue', current.value)
  open.value = false
}
</script>

<template>
  <button type="button" class="swatch-field" @click="show">
    <span class="chip" :style="{ background: modelValue }" />
    <span>{{ label }}</span>
  </button>
  <PixelDialog :open="open" :title="`${label} color`" @close="open = false">
    <div class="presets">
      <button v-for="c in PRESETS" :key="c" type="button" class="preset" :class="{ on: c === current }" :style="{ background: c }" :aria-label="c" @click="preset(c)" />
    </div>
    <label class="slider">Hue
      <input v-model.number="h" type="range" min="0" max="359" class="hue" />
    </label>
    <label class="slider">Color
      <input v-model.number="sat" type="range" min="0" max="100" :style="{ background: `linear-gradient(to right, ${toHex(h, 0, val)}, ${toHex(h, 100, val)})` }" />
    </label>
    <label class="slider">Brightness
      <input v-model.number="val" type="range" min="0" max="100" :style="{ background: `linear-gradient(to right, #000, ${toHex(h, sat, 100)})` }" />
    </label>
    <div class="compare">
      <span class="big" :style="{ background: modelValue }" />
      <span class="arrow">→</span>
      <span class="big" :style="{ background: current }" />
    </div>
    <template #footer>
      <button class="btn" @click="open = false">Cancel</button>
      <button class="btn primary" @click="done">Use color</button>
    </template>
  </PixelDialog>
</template>

<style scoped>
.swatch-field { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; background: none; border: none; color: inherit; padding: 0; cursor: pointer; font-family: inherit; }
.chip { width: 36px; height: 28px; border: 1px solid var(--panel-light); }
.presets { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-bottom: 12px; }
.preset { aspect-ratio: 1; border: 1px solid var(--panel-light); padding: 0; cursor: pointer; }
.preset.on { outline: 2px solid var(--accent); outline-offset: 1px; }
.slider { display: grid; gap: 4px; font-size: 12px; margin-bottom: 10px; }
.slider input { width: 100%; height: 18px; -webkit-appearance: none; appearance: none; border: 1px solid var(--panel-light); }
.slider input.hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.slider input::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 22px; background: #fff; border: 2px solid #000; }
.slider input::-moz-range-thumb { width: 12px; height: 22px; background: #fff; border: 2px solid #000; border-radius: 0; }
.compare { display: flex; align-items: center; justify-content: center; gap: 12px; }
.big { width: 64px; height: 40px; border: 1px solid var(--panel-light); }
</style>
