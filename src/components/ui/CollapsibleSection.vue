<script setup lang="ts">
import { computed, nextTick, provide, ref } from 'vue'
import { injectAccordion, SECTION_OPEN } from './accordion'

// A collapsible panel. Inside a screen that called provideAccordion(), opening one
// section closes the others; on its own it toggles independently.

const props = defineProps<{
  id: string
  title: string
  /** A tutorial pointing here: outlines the section and shows this note at its top. */
  guide?: string
}>()

const group = injectAccordion()
const localOpen = ref(false)
const open = computed(() => (group ? group.value === props.id : localOpen.value))
provide(SECTION_OPEN, open)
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
  <details ref="el" class="panel section" :class="{ guided: guide }" :open="open">
    <summary @click.prevent="toggle">
      <span>{{ title }}<slot name="tags" /></span>
    </summary>
    <p v-if="guide" class="guide-note">{{ guide }}</p>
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
.section.guided { outline: 2px solid var(--accent); outline-offset: -2px; }
.guide-note { margin: 0 0 12px; padding: 8px 10px; border-left: 3px solid var(--accent); background: var(--panel-light); line-height: 1.45; }
</style>
