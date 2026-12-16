<script setup lang="ts">
import { computed } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { usePlayerCardStore } from '@/stores/playerCard'
import type { ImpactLine } from '@/data/rules/proposalText'
import type { RuleVoice } from '@/types/game'

// One rule proposal in full (Jeff, Dec 16): what it means, in today's football, what it would
// change here, the case for and against, and real life. Later leaves it open.

export interface ProposalView {
  id: string
  title: string
  proponent: string
  means: string
  today: string
  for: string
  against: string
  real: string | null
  voices: { for: RuleVoice; against: RuleVoice }
  impact: ImpactLine[]
  /** Current and proposed values of rules the owner sees as values. */
  changes: { id: string; name: string; from: string; to: string }[]
}

defineProps<{ proposal: ProposalView | null }>()
const card = usePlayerCardStore()
const emit = defineEmits<{ close: []; accept: [id: string]; reject: [id: string] }>()
const sized = ([, direction, size]: ImpactLine) => (size ? `${direction}, ${size}` : direction)
</script>

<template>
  <PixelDialog :open="!!proposal" :title="proposal?.title ?? ''" @close="emit('close')">
    <!-- Keyed, so each proposal opens scrolled to its top -->
    <div v-if="proposal" :key="proposal.id" class="scroll">
      <p class="by">Proposed by {{ proposal.proponent.toLowerCase() }}</p>

      <h3>What it means</h3>
      <p>{{ proposal.means }}</p>
      <ul v-if="proposal.changes.length" class="details">
        <li v-for="c in proposal.changes" :key="c.id">
          <span>{{ c.name }}</span>
          <span>{{ c.from }} → <strong>{{ c.to }}</strong></span>
        </li>
      </ul>

      <h3>In today's football</h3>
      <p>{{ proposal.today }}</p>

      <h3>What it would change</h3>
      <ul v-if="proposal.impact.length" class="impact">
        <li v-for="line in proposal.impact" :key="line[0]">
          <span>{{ line[0] }}</span>
          <strong>{{ sized(line) }}</strong>
        </li>
      </ul>
      <p v-else>Little or nothing you'd notice on the field.</p>

      <h3>The argument</h3>
      <div v-for="side in (['for', 'against'] as const)" :key="side" class="voice">
        <p><span class="side">{{ side === 'for' ? 'For:' : 'Against:' }}</span> "{{ proposal[side] }}"</p>
        <p class="who">
          <!-- A player opens his Player Card -->
          <button v-if="proposal.voices[side].playerId" class="name" @click="card.open(proposal.voices[side].playerId!)">{{ proposal.voices[side].name }}</button>
          <span v-else>{{ proposal.voices[side].name }}</span>, {{ proposal.voices[side].role }}
        </p>
      </div>

      <template v-if="proposal.real">
        <h3>In real life</h3>
        <p>{{ proposal.real }}</p>
      </template>
    </div>
    <template #footer>
      <button class="btn" @click="proposal && emit('reject', proposal.id)">Reject</button>
      <button class="btn" @click="emit('close')">Later</button>
      <button class="btn primary" @click="proposal && emit('accept', proposal.id)">Accept</button>
    </template>
  </PixelDialog>
</template>

<style scoped>
.scroll { max-height: 62vh; overflow-y: auto; font-size: 13px; line-height: 1.45; }
p { margin: 0 0 4px; }
.by { font-size: 12px; opacity: 0.8; }
h3 { margin: 12px 0 4px; color: var(--accent); font-size: 12px; text-transform: uppercase; }
.impact { margin: 0; padding: 0; list-style: none; }
.impact li { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; border-bottom: 1px solid var(--panel-light); }
.impact strong { text-align: right; flex-shrink: 0; max-width: 55%; }
.voice { margin-bottom: 10px; }
.who { font-size: 12px; opacity: 0.85; }
.name { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; text-decoration: underline; cursor: pointer; }
.side { color: var(--accent); }
</style>
