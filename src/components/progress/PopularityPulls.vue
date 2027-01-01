<script setup lang="ts">
import { computed, inject } from 'vue'
import { SECTION_OPEN } from '@/components/ui/accordion'
import { sizeOf, type Pulls } from '@/engine/world/pulls'

// What is helping and hurting popularity (Jeff, Dec 31), in place of an explanation of how it works.

/** `read` works the lists out; it takes a moment, so it waits until the section is opened. */
const props = defineProps<{ read: () => Pulls; title?: string }>()
const open = inject(SECTION_OPEN, null)
const pulls = computed<Pulls>(() => (open && !open.value ? { good: [], bad: [] } : props.read()))
const sides = computed(() => [
  { id: 'good', label: 'Helping', mark: '+', items: pulls.value.good },
  { id: 'bad', label: 'Hurting', mark: '−', items: pulls.value.bad },
])
</script>

<template>
  <div class="pulls">
    <h3 v-if="title">{{ title }}</h3>
    <section v-for="s in sides" :key="s.id" :class="s.id">
      <h4>{{ s.label }}</h4>
      <ul v-if="s.items.length">
        <li v-for="p in s.items" :key="p.text"><span class="mark" aria-hidden="true">{{ s.mark }}</span><span>{{ p.text }}</span><small>{{ sizeOf(p) }}</small></li>
      </ul>
      <p v-else>Nothing much right now.</p>
    </section>
  </div>
</template>

<style scoped>
.pulls { margin-top: 12px; }
h3 { margin: 0 0 4px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
h4 { margin: 6px 0 2px; font-size: 12px; }
.good h4, .good .mark { color: var(--good); }
.bad h4, .bad .mark { color: var(--bad); }
ul { list-style: none; margin: 0; padding: 0; }
li { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 6px; padding: 3px 0; font-size: 13px; line-height: 1.35; }
.mark { font-weight: bold; }
small { font-size: 11px; opacity: 0.7; line-height: 18px; }
p { margin: 2px 0; font-size: 12px; opacity: 0.7; }
</style>
