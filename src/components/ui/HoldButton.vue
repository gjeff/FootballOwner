<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

// A button that keeps going while it is held (Jeff, Dec 29): one step for a tap; held, another
// after a pause, then one after another at an easy pace. `done` runs once when it is let go, for
// a change too heavy to save at every step.

const props = defineProps<{ step: () => void; done?: () => unknown; disabled?: boolean }>()

/** Before it starts repeating, and between steps after that. */
const HOLD_MS = 500
const REPEAT_MS = 200

let timer = 0
/** The hold already took steps, so letting go isn't one more. */
let repeated = false
let undone = false

function take() {
  props.step()
  undone = true
}
function again() {
  if (props.disabled) return stop()
  repeated = true
  take()
  timer = window.setTimeout(again, REPEAT_MS)
}
function start(e: PointerEvent) {
  if (e.button !== 0 || props.disabled) return
  stop()
  repeated = false
  timer = window.setTimeout(again, HOLD_MS)
}
function stop() {
  window.clearTimeout(timer)
  if (!undone) return
  undone = false
  void props.done?.()
}
function click(e: MouseEvent) {
  // A click from the keyboard (detail 0) is always one step.
  if (!repeated || e.detail === 0) take()
  repeated = false
  stop()
}
// At the limit the button is disabled and hears no more of the pointer.
watch(() => props.disabled, (d) => { if (d) stop() })
onBeforeUnmount(stop)
</script>

<template>
  <button type="button" class="btn hold" :disabled="disabled" @pointerdown="start" @pointerup="stop" @pointercancel="stop" @pointerleave="stop" @contextmenu.prevent @click="click"><slot /></button>
</template>

<style scoped>
.hold { touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
</style>
