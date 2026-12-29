<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import StaffDetails from './StaffDetails.vue'
import { useGameStore } from '@/stores/game'
import { useHelpStore } from '@/stores/help'
import { shortlistView, type Candidate } from '@/engine/staff/view'
import { canFill } from '@/engine/staff/hiring'
import { formatSalary } from '@/utils/format'

// Hiring one job (General Management & Coaching §13-§14; Jeff, Dec 13): a popup for a single
// vacancy at a time, in order, because the GM weighs in on the head coach and the head coach on
// the coordinators. After a hire it moves on to the next job that can be filled, and closes when
// there are none. The shortlist is fixed for the vacancy; salary demands are firm.

const props = defineProps<{ decisionId: string | null }>()
const emit = defineEmits<{ close: [] }>()
const store = useGameStore()

const current = ref<string | null>(null)
/** The vacancy on screen: the one asked for, else the next fillable one after a hire. */
const decision = computed(() => {
  const g = store.game
  const open = g.decisions.filter((d) => d.kind === 'staffVacancy' && d.refs.franchiseId === g.userFranchiseId && canFill(g, d))
  return open.find((d) => d.id === (current.value ?? props.decisionId)) ?? (current.value ? open[0] : null) ?? null
})
const view = computed(() => (decision.value ? shortlistView(store.game, decision.value) : null))

const help = useHelpStore()
watch(() => !!view.value, (open) => { if (open) void help.showOnce('hiring') }, { immediate: true })

const intro = computed(() => {
  const base = "Salary demands are firm. Bands are the industry's estimate; wider means less is known."
  return view.value?.recommender ? `${base} The ${view.value.recommender.replace(' Suggestion', '')} pick is marked.` : base
})

const article = computed(() => (view.value?.role === 'OC' ? 'an' : 'a'))

/** Whose reading the second overall is: your GM (head coach job) or your head coach (coordinators). */
const recommenderShort = computed(() => (view.value?.role === 'HC' ? 'your GM' : 'your head coach'))

const confirming = ref<Candidate | null>(null)
async function hire() {
  const c = confirming.value
  const d = decision.value
  confirming.value = null
  if (!c || !d) return
  await store.hireStaff(d.id, c.id)
  // Go on to the next job that can now be filled (its recommender is in place); none left, done.
  const g = store.game
  const next = g.decisions.find((x) => x.kind === 'staffVacancy' && x.refs.franchiseId === g.userFranchiseId && canFill(g, x))
  if (next) current.value = next.id
  else close()
}
function close() {
  current.value = null
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="view && decision" class="overlay" @click.self="close">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="`Hire ${article} ${view.title}`">
        <header class="top">
          <div class="title">
            <h2>Hire {{ article }} {{ view.title }}</h2>
            <button class="close" aria-label="Close" @click="close">✕</button>
          </div>
          <p v-if="view.reason" class="reason">{{ view.reason }}</p>
          <p class="sub">{{ intro }}</p>
        </header>
        <div class="body">
          <article v-for="c in view.candidates" :key="c.id" class="candidate">
            <div class="head">
              <span class="name">{{ c.name }}</span>
              <button class="btn" :disabled="store.busy" @click="confirming = c">Hire</button>
            </div>
            <p class="pitch">{{ c.pitch }}</p>
            <StaffDetails :person-id="c.id" :for-role="view.role">
              <p class="meta">Age {{ c.age }} · asks {{ formatSalary(c.demand) }}/yr</p>
              <p class="overall">
                Overall as {{ view.role === 'GM' ? 'GM' : view.title.toLowerCase() }}: <strong>{{ c.overall }}</strong> industry
                <template v-if="c.recommenderOverall !== null"> · <strong>{{ c.recommenderOverall }}</strong> {{ recommenderShort }}</template>
              </p>
              <div v-if="c.suggested || c.currentJob || c.calls" class="badges">
                <span v-if="c.suggested" class="badge suggest">{{ view.recommender }}</span>
                <span v-if="c.calls" class="badge">{{ c.calls }}</span>
                <span v-if="c.currentJob" class="badge" :class="{ internal: c.internal }">{{ c.currentJob }}</span>
              </div>
            </StaffDetails>
          </article>
          <p v-if="!view.candidates.length" class="note">No one is available for this job right now.</p>
        </div>
      </div>
    </div>

    <PixelDialog :open="!!confirming" :title="`Hire ${confirming?.name ?? ''}?`" @close="confirming = null">
      <p v-if="confirming && view">
        {{ confirming.name }} becomes your {{ view.title.toLowerCase() }} at {{ formatSalary(confirming.demand) }} a year.
        <template v-if="confirming.internal"> He is already on your staff as {{ confirming.currentJob?.replace(/^Your /, 'your ') }}; that job will open.</template>
        <template v-else-if="confirming.currentJob"> He is leaving his job as {{ confirming.currentJob }} for this promotion.</template>
      </p>
      <template #footer>
        <button class="btn" @click="confirming = null">Cancel</button>
        <button class="btn" @click="hire">Hire</button>
      </template>
    </PixelDialog>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; z-index: 9; padding: 8px; } /* above the pinned banner (6), below dialogs (10) so its confirmation shows */
.sheet {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  width: min(560px, 100%); max-height: min(94vh, 100%); display: flex; flex-direction: column; min-height: 0;
}
.top { padding: 10px 12px 8px; border-bottom: 2px solid var(--panel-light); flex: none; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 16px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.reason { margin: 4px 0 0; font-size: 13px; line-height: 1.4; }
.sub { margin: 4px 0 0; font-size: 11px; opacity: 0.8; line-height: 1.4; }
.body { overflow-y: auto; padding: 4px 12px 14px; min-height: 0; }
.candidate { border-bottom: 1px solid var(--panel-light); padding: 10px 0; display: grid; gap: 6px; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.name { font-size: 15px; color: var(--accent); }
.pitch { margin: 0; font-size: 13px; line-height: 1.4; font-style: italic; }
.meta { margin: 0; font-size: 12px; opacity: 0.8; }
.overall { margin: 0; font-size: 12px; }
.overall strong { color: var(--accent); }
.badges { display: flex; flex-wrap: wrap; gap: 6px; }
.badge { font-size: 11px; padding: 1px 6px; border: 1px solid var(--panel-light); opacity: 0.9; }
.badge.suggest { border-color: var(--accent); color: var(--accent); }
.badge.internal { border-color: var(--chart-3); color: var(--chart-3); }
.note { margin: 8px 0; font-size: 12px; opacity: 0.8; }
</style>
