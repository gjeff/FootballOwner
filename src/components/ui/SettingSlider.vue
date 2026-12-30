<script setup lang="ts">
import { nextTick, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    modelValue: number
    description?: string
    /** Shown instead of the bare number. */
    valueText?: string
    /** Draws a dotted marker on the track: the league average, unless baselineTitle says otherwise. */
    baseline?: number
    baselineTitle?: string
    lowLabel?: string
    /** Optional label under the middle of the track. */
    midLabel?: string
    highLabel?: string
    disabled?: boolean
    /** Shown under the slider while it is disabled. */
    disabledNote?: string
  }>(),
  { disabled: false, baselineTitle: 'League average' },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  /** Fires when the player lets go: a good moment to save. */
  commit: []
}>()

const input = ref<HTMLInputElement | null>(null)

function onInput(e: Event) {
  emit('update:modelValue', Number((e.target as HTMLInputElement).value))
  // The parent may clamp or rebalance, so snap the thumb back to whatever it kept.
  nextTick(() => {
    if (input.value) input.value.value = String(props.modelValue)
  })
}
</script>

<template>
  <div class="setting" :class="{ disabled }">
    <div class="head">
      <span>{{ label }}</span>
      <span class="value">{{ valueText ?? modelValue }}</span>
    </div>
    <p v-if="description" class="hint">{{ description }}</p>

    <div class="track" :style="{ '--v': modelValue / 100, '--avg': (baseline ?? 0) / 100 }">
      <div class="rail"><div class="fill" /></div>
      <span v-if="baseline !== undefined" class="avg" :title="baselineTitle" />
      <input
        ref="input"
        type="range"
        min="0"
        max="100"
        step="1"
        :value="modelValue"
        :disabled="disabled"
        :aria-label="label"
        @input="onInput"
        @change="emit('commit')"
      />
    </div>

    <div v-if="lowLabel || highLabel" class="poles" :class="{ three: midLabel }">
      <span>{{ lowLabel }}</span>
      <span v-if="midLabel" class="mid">{{ midLabel }}</span>
      <span>{{ highLabel }}</span>
    </div>
    <p v-if="disabled && disabledNote" class="hint">{{ disabledNote }}</p>
  </div>
</template>

<style scoped>
.setting { display: grid; gap: 4px; padding: 8px 0; }
.setting.disabled { opacity: 0.5; }
.head { display: flex; justify-content: space-between; gap: 12px; }
.value { color: var(--accent); font-variant-numeric: tabular-nums; }
.hint { margin: 0; font-size: 12px; opacity: 0.7; line-height: 1.4; }
.poles { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; opacity: 0.8; }
.poles.three { display: grid; grid-template-columns: 1fr auto 1fr; }
.poles.three > :last-child { text-align: right; }

.track { --thumb: 16px; position: relative; height: 32px; }
.rail {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 8px;
  transform: translateY(-50%);
  background: var(--shadow);
  box-shadow: 0 0 0 var(--px) var(--ink);
}
.fill {
  height: 100%;
  background: var(--good);
  width: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--v));
}
.avg {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--avg));
  border-left: 2px dotted var(--ink);
  transform: translateX(-1px);
  pointer-events: none;
}

input[type='range'] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  background: transparent;
  -webkit-appearance: none;
  appearance: none;
  cursor: pointer;
}
input[type='range']:disabled { cursor: default; }
input[type='range']::-webkit-slider-runnable-track { height: 32px; background: transparent; }
input[type='range']::-moz-range-track { height: 32px; background: transparent; }
input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none;
  box-sizing: border-box;
  width: var(--thumb);
  height: 24px;
  margin-top: 4px;
  background: var(--accent);
  border: 2px solid var(--ink);
  border-radius: 0;
}
input[type='range']::-moz-range-thumb {
  box-sizing: border-box;
  width: var(--thumb);
  height: 24px;
  background: var(--accent);
  border: 2px solid var(--ink);
  border-radius: 0;
}
input[type='range']:disabled::-webkit-slider-thumb { background: var(--panel-light); }
input[type='range']:disabled::-moz-range-thumb { background: var(--panel-light); }
input[type='range']:focus-visible::-webkit-slider-thumb { outline: 2px solid var(--ink); outline-offset: 2px; }
input[type='range']:focus-visible::-moz-range-thumb { outline: 2px solid var(--ink); outline-offset: 2px; }
</style>
