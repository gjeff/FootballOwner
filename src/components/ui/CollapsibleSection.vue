<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { injectAccordion } from './accordion'

// A collapsible panel. Inside a screen that called provideAccordion(), opening one
// section closes the others; on its own it toggles independently.

const props = defineProps<{ id: string; title: string }>()

const group = injectAccordion()
const localOpen = ref(false)
const open = computed(() => (group ? group.value === props.id : localOpen.value))
const el = ref<HTMLDetailsElement>()

function toggle() {
  const opening = !open.value
  if (group) group.value = opening ? props.id : null
  else localOpen.value = opening
  // Keep the newly opened section on screen once the previous one collapses.
  if (opening) nextTick(() => el.value?.scrollIntoView({ block: 'nearest' }))
}
</script>

<template>
  <details ref="el" class="panel section" :open="open">
    <summary @click.prevent="toggle">
      <span>{{ title }}<slot name="tags" /></span>
    </summary>
    <slot />
  </details>
</template>

<style scoped>
.section > summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 28px;
  cursor: pointer;
  list-style: none;
  color: var(--accent);
  font-weight: bold;
  text-transform: uppercase;
}
.section > summary::-webkit-details-marker { display: none; }
.section > summary::after { content: '▾'; }
.section[open] > summary::after { content: '▴'; }
.section[open] > summary { margin-bottom: 8px; }
</style>
