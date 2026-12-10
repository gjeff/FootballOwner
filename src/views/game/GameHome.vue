<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import ManagementFrame from './ManagementFrame.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { nextPhase, weeksIn } from '@/engine/calendar/plan'
import { teamFullName } from '@/engine/league/teamNames'
import { canShrink } from '@/engine/finance/league/edit'
import { PHASE_TITLES, type PendingDecision, type Phase } from '@/types/game'
import type { AdvanceRequest } from '@/types/calendar'
import { formatDate, formatPercent } from '@/utils/format'

// The in-game home. At the Start of League Year it is the Draft 13 overview (previous
// results, finances, fans, vacancies, opportunities, links to management screens); those
// panels fill in as each system is ported. In every phase it carries the advance controls.

const router = useRouter()
const store = useGameStore()

const g = computed(() => store.game)
const plan = computed(() => g.value.yearPlan!)
const clock = computed(() => g.value.clock)
const phaseTitle = computed(() => PHASE_TITLES[clock.value.phase])

const OFFSEASON: Phase[] = ['StartOfLeagueYear', 'FreeAgency', 'Draft', 'OffseasonWorkouts', 'TrainingCamp']
const inOffseason = computed(() => OFFSEASON.includes(clock.value.phase))
const phaseWeeks = computed(() => weeksIn(plan.value, clock.value.phase))
const weeksLeft = computed(() => (clock.value.gameWeek === null ? 0 : phaseWeeks.value.length - clock.value.gameWeek + 1))

const next = computed(() => nextPhase(plan.value, clock.value.phase))
const nextLabel = computed(() =>
  next.value ? `Advance to ${PHASE_TITLES[next.value]}` : `Start the ${clock.value.leagueYear + 1} League Year`,
)

const regularWeeks = computed(() => weeksIn(plan.value, 'RegularSeason'))
const seasonLine = computed(() => {
  const w = regularWeeks.value
  if (!w.length) return ''
  return `${w.length} weeks, ${formatDate(w[0]!.date, { year: false })} to ${formatDate(w.at(-1)!.date)}`
})
const champion = computed(() => {
  const p = plan.value
  if (p.phases.Championship.skipped) return 'Best record in the standings'
  return `Championship game, ${formatDate(weeksIn(p, 'Championship')[0]!.date)}`
})

const franchises = computed(() =>
  g.value.franchises.map((f) => ({ ...f, city: getCity(f.cityId) })),
)

const mine = computed(() => g.value.userFranchiseId)
const fullName = (p?: { firstName: string; lastName: string }) => (p ? `${p.firstName} ${p.lastName}` : 'Vacant')
const headCoach = computed(() => fullName(g.value.coaches.find((c) => c.teamId === mine.value && c.role === 'HC')))
const generalManager = computed(() => fullName(g.value.gms.find((x) => x.teamId === mine.value)))
const rosterSize = computed(() => g.value.players.filter((p) => p.teamId === mine.value).length)

const economy = computed(() => g.value.economy)
const pct = (v: number) => formatPercent(v, 1)

const decisions = computed(() => g.value.decisions)
const stoppedFor = computed(() => (store.lastOutcome?.stop.reason === 'decision' ? store.lastOutcome.stop.decisionIds : []))

async function go(request: AdvanceRequest) {
  const outcome = await store.advance(request)
  if (outcome?.stop.reason === 'gameOver') router.push({ name: 'entry' })
}

// What each decision asks, and where it is answered.
const teamName = (id: unknown) => {
  const f = g.value.franchises.find((x) => x.id === id)
  return f ? teamFullName(f) : 'A franchise'
}
function describe(d: PendingDecision) {
  if (d.kind === 'franchiseFailure') return `${teamName(d.refs.franchiseId)} has failed: it ended the year at D with debt.`
  if (d.kind === 'strikeOnset') {
    const strike = g.value.leagueFinances?.labor.strike
    return strike ? `The players are on strike: ${strike.participants} walked out, ${strike.unpaidWeeks} unpaid weeks so far.` : 'The players are on strike.'
  }
  if (d.kind === 'mediaOfferExpiring') {
    return d.refs.scope === 'league'
      ? 'A league media proposal lapses at the end of the Start of League Year.'
      : 'A media offer for your franchise lapses at the end of the Start of League Year.'
  }
  return d.kind
}
const shrinkAllowed = computed(() => canShrink(g.value))
// Lands on the right finance screen with the media section open and that offer's dialog showing.
const reviewMedia = (d: PendingDecision) =>
  router.push({
    name: d.refs.scope === 'league' ? 'league-finances' : 'franchise-finances',
    query: { review: String(d.refs.opportunityId) },
  })
</script>

<template>
  <ManagementFrame screen="game">
    <!-- Decisions first: they're why advancement stopped. -->
    <section v-if="decisions.length" class="panel">
      <h2>Needs your attention</h2>
      <div v-for="d in decisions" :key="d.id" class="decision">
        <p>
          {{ describe(d) }}
          <span class="tag">{{ d.mandatory ? 'Required' : 'Optional' }}<template v-if="stoppedFor.includes(d.id)"> · new</template></span>
        </p>
        <div v-if="d.kind === 'franchiseFailure'" class="actions">
          <button class="btn" :disabled="store.busy" @click="store.resolveFailure(String(d.refs.franchiseId), 'replace')">Find New Ownership</button>
          <button class="btn" :disabled="store.busy || !shrinkAllowed" @click="store.resolveFailure(String(d.refs.franchiseId), 'shrink')">
            Shrink the League
          </button>
          <p v-if="!shrinkAllowed" class="hint">The league is at its minimum size, so it can't shrink.</p>
        </div>
        <div v-else-if="d.kind === 'strikeOnset'" class="actions">
          <button class="btn" @click="router.push({ name: 'league-rules' })">Negotiate</button>
        </div>
        <div v-else-if="d.kind === 'mediaOfferExpiring'" class="actions">
          <button class="btn" @click="reviewMedia(d)">Review Offer</button>
        </div>
      </div>
    </section>

    <template v-if="clock.phase === 'StartOfLeagueYear'">
      <section class="panel">
        <h2>{{ teamFullName(store.userFranchise) }}</h2>
        <ul class="details">
          <li><span>Head coach</span><span>{{ headCoach }}</span></li>
          <li><span>General manager</span><span>{{ generalManager }}</span></li>
          <li><span>Roster</span><span>{{ rosterSize }} players</span></li>
          <li><span>Stadium</span><span>{{ g.finances[g.userFranchiseId]?.stadium.name }}</span></li>
          <li><span>Founded</span><span>{{ store.userFranchise.foundedYear }}</span></li>
        </ul>
      </section>

      <section class="panel">
        <h2>{{ clock.leagueYear }} season</h2>
        <ul class="details">
          <li><span>Regular season</span><span>{{ seasonLine }}</span></li>
          <li><span>Champion</span><span>{{ champion }}</span></li>
          <li><span>Draft</span><span>{{ plan.phases.Draft.skipped ? 'None' : formatDate(plan.phases.Draft.start, { year: false }) }}</span></li>
        </ul>
      </section>

      <section class="panel">
        <h2>Economy</h2>
        <ul class="details">
          <li><span>Conditions</span><span>{{ economy.condition }}</span></li>
          <li><span>Inflation</span><span>{{ pct(economy.actual.inflation) }}</span></li>
          <li><span>Growth</span><span>{{ pct(economy.actual.growth) }}</span></li>
          <li><span>Interest rate</span><span>{{ pct(economy.actual.baseRate) }}</span></li>
        </ul>
      </section>

      <section class="panel">
        <h2>{{ g.league.name }}</h2>
        <ul class="details">
          <li v-for="f in franchises" :key="f.id" :class="{ mine: f.id === g.userFranchiseId }">
            <span>{{ teamFullName(f) }}</span>
            <span>{{ f.city.state }}</span>
          </li>
        </ul>
      </section>
    </template>

    <section v-else-if="phaseWeeks.length" class="panel">
      <h2>{{ phaseTitle }}</h2>
      <ul class="details">
        <li v-if="clock.gameWeek !== null"><span>Next</span><span>Week {{ clock.gameWeek }} of {{ phaseWeeks.length }}</span></li>
        <li v-else><span>Weeks</span><span>All {{ phaseWeeks.length }} played</span></li>
      </ul>
    </section>

    <!-- Advance controls. They live with the content rather than in a confirm bar, so all of them fit. -->
    <section class="panel controls">
      <template v-if="weeksLeft > 0">
        <button class="btn primary" :disabled="store.busy" @click="go({ kind: 'playWeek' })">Play Week {{ clock.gameWeek }}</button>
        <button class="btn" :disabled="store.busy" @click="go({ kind: 'simWeek' })">Simulate Week</button>
        <button v-if="weeksLeft > 1" class="btn" :disabled="store.busy" @click="go({ kind: 'weeks', count: weeksLeft })">
          Simulate {{ weeksLeft }} Weeks
        </button>
      </template>
      <button v-if="inOffseason" class="btn primary" :disabled="store.busy" @click="go({ kind: 'throughOffseason' })">
        Advance Through Offseason
      </button>
      <button class="btn" :disabled="store.busy" @click="go({ kind: 'endOfPhase' })">{{ nextLabel }}</button>
    </section>
  </ManagementFrame>
</template>

<style scoped>
.controls { display: grid; gap: 8px; }
.mine { color: var(--accent); }
.decision + .decision { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line, rgba(255, 255, 255, 0.15)); }
.decision p { margin: 0 0 8px; line-height: 1.4; }
.tag { margin-left: 6px; font-size: 12px; opacity: 0.7; }
.actions { display: grid; gap: 8px; }
.hint { font-size: 12px; opacity: 0.8; }
</style>
