<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAttentionStore } from '@/stores/attention'
import { useRoute, useRouter } from 'vue-router'
import ManagementFrame from './ManagementFrame.vue'
import HireDialog from '@/components/staff/HireDialog.vue'
import PersonnelDialog from '@/components/players/PersonnelDialog.vue'
import { describeDecision } from '@/engine/acquisition/view'
import { useDealsStore } from '@/stores/deals'
import { useHelpStore } from '@/stores/help'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { nextStop, weeksIn } from '@/engine/calendar/plan'
import { teamFullName, teamShortName } from '@/engine/league/teamNames'
import { bidText } from '@/engine/expansion/bids'
import { expansionNow } from '@/engine/expansion/protect'
import { adviceText } from '@/engine/relocation/review'
import { canShrink } from '@/engine/finance/league/edit'
import { PHASE_TITLES, type PendingDecision } from '@/types/game'
import type { AdvanceRequest } from '@/types/calendar'
import type { StaffRole } from '@/types/people'
import { ROLE_TITLES } from '@/engine/staff/staff'
import { canFill } from '@/engine/staff/hiring'
import { formatDate, formatPercent } from '@/utils/format'
import { weekName, weeksWord } from '@/utils/weekLabel'
import { useDevModeStore } from '@/stores/devMode'
import { weeksToPlay } from '@/engine/season/playersOfGame'
import { useAdvance, usePlayWeeks } from './advanceFlow'
import { gameToShow, WEEKLY_PHASES } from './watch'

// The in-game home. At the Start of League Year it is the Draft 13 overview (previous
// results, finances, fans, vacancies, opportunities, links to management screens); those
// panels fill in as each system is ported. In every phase it carries the advance controls.

const router = useRouter()
const route = useRoute()
const help = useHelpStore()
const store = useGameStore()

const g = computed(() => store.game)
const plan = computed(() => g.value.yearPlan!)
const clock = computed(() => g.value.clock)
const phaseTitle = computed(() => PHASE_TITLES[clock.value.phase])

const phaseWeeks = computed(() => weeksIn(plan.value, clock.value.phase))
const weeksLeft = computed(() => (clock.value.gameWeek === null ? 0 : phaseWeeks.value.length - clock.value.gameWeek + 1))

const next = computed(() => nextStop(plan.value, clock.value.phase))
const thisWeek = computed(() => weekName(clock.value.phase, clock.value.gameWeek))
const nextLabel = computed(() =>
  clock.value.phase === 'TrainingCamp' ? 'Set Up Training Camp'
  : next.value ? `Advance to ${PHASE_TITLES[next.value]}` : `Start the ${clock.value.leagueYear + 1} League Year`,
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

// Staff vacancies show one step at a time: GM, then head coach, then both coordinators together.
// A vacancy whose prerequisite job is still open waits (it still blocks advancement).
// The hiring popup, one job at a time (General Management & Coaching §14).
const hiringFor = ref<string | null>(null)
// Personnel decisions (Player Acquisition §4): signings, renewals, foundation players, cuts.
const choosingFor = ref<string | null>(null)
// Trade offers and the GM's trade ideas open the deals dialog (§7).
const deals = useDealsStore()
const PERSONNEL = ['personnelAcquisition', 'importantRelease']
const decisions = computed(() => g.value.decisions.filter((d) => d.kind !== 'staffVacancy' || canFill(g.value, d)))

// The current season: the latest Game Week's scores and this week's schedule.
const currentSeason = computed(() => (g.value.season?.year === clock.value.leagueYear ? g.value.season : null))
const shortName = (id: string) => {
  const f = g.value.franchises.find((x) => x.id === id)
  return f ? teamShortName(g.value, f) : id
}
const lastWeek = computed(() => {
  const season = currentSeason.value
  if (!season?.lastWeek) return []
  return season.lastWeek.results.map((r) => {
    const game = season.games.find((x) => x.id === r.gameId)
    return {
      id: r.gameId, home: shortName(r.homeId), away: shortName(r.awayId), homeScore: r.score[0], awayScore: r.score[1], ot: r.overtimePeriods > 0,
      neutral: !!game?.neutral, mine: r.homeId === g.value.userFranchiseId || r.awayId === g.value.userFranchiseId,
    }
  })
})
// This Game Week's schedule (Jeff, Dec 13: instead of the standings, which have their own screen),
// with final scores for games already played.
const weekGames = computed(() => {
  const season = currentSeason.value
  const week = clock.value.gameWeek
  if (!season || week === null) return []
  return season.games
    .filter((x) => x.phase === clock.value.phase && x.week === week)
    .map((x) => {
      const box = season.box[x.id]
      return {
        id: x.id, home: shortName(x.homeId), away: shortName(x.awayId), neutral: x.neutral, played: x.played && !!box,
        score: box ? `${box.score[1]}-${box.score[0]}` : '', mine: x.homeId === g.value.userFranchiseId || x.awayId === g.value.userFranchiseId,
      }
    })
})
// The latest Game Week's game, finished, with its box score and drives (Jeff, Dec 14).
const detailsGame = computed(() => gameToShow(g.value, false))
const stoppedFor = computed(() => (store.lastOutcome?.stop.reason === 'decision' ? store.lastOutcome.stop.decisionIds : []))

// Required decisions first: the notice, and the Needs Your Attention section in view (Jeff, Dec 13).
const attention = useAttentionStore()
const attentionPanel = ref<HTMLElement | null>(null)
const showAttention = () => nextTick(() => attentionPanel.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
watch(() => attention.pulse, showAttention)
onMounted(() => {
  if (attention.notice) showAttention()
  // Straight on to the first hire from a new game's Team Settings; the Overview explains itself after that.
  const job = route.query.hire ? decisions.value.find((d) => d.kind === 'staffVacancy') : undefined
  if (job) hiringFor.value = job.id
  else if (!store.settingUp) void help.showOnce('screen:game')
})
function closeHiring() {
  hiringFor.value = null
  void help.showOnce('screen:game')
}
onBeforeUnmount(() => attention.clear())

const advance = useAdvance()
const go = (request: AdvanceRequest) => advance(request)
// Several weeks in a row, still watched (Jeff, Dec 28).
const playWeeks = usePlayWeeks()
/** The season's awards, from its end until the new year is under way (always in Go To). */
const seasonAwards = computed(() => (clock.value.phase === 'EndOfLeagueYear' || clock.value.phase === 'StartOfLeagueYear' ? g.value.awards?.at(-1)?.year : undefined))
/** This year's camp, until a week of games has a newer review. It stands in for the one before it: only the last phase's review is offered (Jeff, Dec 30). */
const playedSince = computed(() => g.value.review?.kind === 'week' && g.value.review.key.startsWith(`${clock.value.leagueYear}:`))
const campReview = computed(() => g.value.trainingCamp?.report?.year === clock.value.leagueYear && !playedSince.value && (clock.value.phase === 'Preseason' || (clock.value.phase === 'RegularSeason' && clock.value.gameWeek === 1)))
function moveOn() {
  if (clock.value.phase === 'TrainingCamp') void router.push({ name: 'training-camp' })
  else void go({ kind: 'endOfPhase' })
}
const severalWeeks = computed(() => weeksToPlay(g.value))
// Simulating weeks is for development (Jeff, Dec 15): playing the season means playing its games.
const dev = useDevModeStore()
/** Moving on to the next phase waits until the season's games are played. */
const canSkipAhead = computed(() => dev.on || weeksLeft.value === 0 || !WEEKLY_PHASES.includes(clock.value.phase))

// What each decision asks, and where it is answered.
const teamName = (id: unknown) => {
  const f = g.value.franchises.find((x) => x.id === id)
  return f ? teamFullName(f) : 'A franchise'
}
function describe(d: PendingDecision) {
  if (d.kind === 'teamDirection') return 'Decide what kind of team you want to build. Then you can hire your staff.'
  if (d.kind === 'staffVacancy') {
    const title = ROLE_TITLES[d.refs.role as StaffRole].toLowerCase()
    const need = title.startsWith('offensive') ? `an ${title}` : `a ${title}`
    // Why the job is open (Jeff, Dec 17), when there is something to tell.
    return d.refs.reason ? `${d.refs.reason} You need a new ${title}. Choose one from the shortlist.` : `You need ${need}. Choose one from the shortlist.`
  }
  if (PERSONNEL.includes(d.kind) || d.kind === 'tradeOffer') return describeDecision(g.value, d)
  if (d.kind === 'franchiseFailure') return `${teamName(d.refs.franchiseId)} has failed: it ended the year at D with debt.`
  if (d.kind === 'strikeOnset') {
    const strike = g.value.leagueFinances?.labor.strike
    return strike ? `The players are on strike: ${strike.participants} walked out, ${strike.unpaidWeeks} unpaid weeks so far.` : 'The players are on strike.'
  }
  if (d.kind === 'catastrophicInjury') {
    const r = g.value.retired.find((x) => x.id === d.refs.playerId)
    return `${r ? `${r.firstName} ${r.lastName}` : 'A player'} of the ${teamName(d.refs.franchiseId)} ${r?.reason === 'deceased' ? 'died after an injury on the field' : 'suffered a catastrophic injury and will never play again'}.`
  }
  if (d.kind === 'mediaOfferExpiring') {
    return d.refs.scope === 'league'
      ? 'A league media proposal lapses at the end of the Start of League Year.'
      : 'A media offer for your franchise lapses at the end of the Start of League Year.'
  }
  if (d.kind === 'relocationAdvice') return adviceText(g.value, d)
  if (d.kind === 'expansionBid') return bidText(d)
  if (d.kind === 'expansionProtect') return `New clubs are joining the league. Choose the ${expansionNow(g.value)?.draft?.protect ?? ''} players they can't have.`
  return d.kind
}
/** Green marks where to go next (Jeff, Dec 17): the first required decision, or else moving on. */
const firstRequired = computed(() => decisions.value.find((d) => d.mandatory)?.id ?? null)
const shrinkAllowed = computed(() => canShrink(g.value))
// Lands on the right finance screen with the media section open and that offer's dialog showing.
const reviewMedia = (d: PendingDecision) =>
  router.push({
    name: d.refs.scope === 'league' ? 'league-finances' : 'franchise-finances',
    query: { review: String(d.refs.opportunityId) },
  })
</script>

<template>
  <ManagementFrame screen="game" columns>
    <!-- Decisions first: they're why advancement stopped. -->
    <section v-if="decisions.length" ref="attentionPanel" class="panel attention across">
      <h2>Needs your attention</h2>
      <p v-if="attention.notice" class="notice">{{ attention.notice }}</p>
      <div v-for="d in decisions" :key="d.id" class="decision">
        <p>
          {{ describe(d) }}
          <span class="tag"><span :class="d.mandatory ? 'required' : 'muted'">{{ d.mandatory ? 'Required' : 'Optional' }}</span><span v-if="stoppedFor.includes(d.id)" class="muted"> · new</span></span>
        </p>
        <div v-if="d.kind === 'teamDirection'" class="actions">
          <button class="btn" :class="{ go: d.id === firstRequired }" @click="router.push({ name: 'team-settings' })">Team Settings</button>
        </div>
        <div v-else-if="d.kind === 'staffVacancy'" class="actions">
          <button class="btn" :class="{ go: d.id === firstRequired }" @click="hiringFor = d.id">Choose</button>
        </div>
        <div v-else-if="d.kind === 'tradeOffer'" class="actions">
          <button class="btn" @click="deals.openDecision(d.id)">Review</button>
        </div>
        <div v-else-if="PERSONNEL.includes(d.kind)" class="actions">
          <button class="btn" :class="{ go: d.id === firstRequired }" @click="choosingFor = d.id">Choose</button>
        </div>
        <div v-else-if="d.kind === 'franchiseFailure'" class="actions">
          <button class="btn" :disabled="store.busy" @click="store.resolveFailure(String(d.refs.franchiseId), 'replace')">Find New Ownership</button>
          <button class="btn" :disabled="store.busy || !shrinkAllowed" @click="store.resolveFailure(String(d.refs.franchiseId), 'shrink')">
            Shrink the League
          </button>
          <p v-if="!shrinkAllowed" class="hint">The league is at its minimum size, so it can't shrink.</p>
        </div>
        <div v-else-if="d.kind === 'strikeOnset'" class="actions">
          <button class="btn" @click="router.push({ name: 'league-rules' })">Negotiate</button>
        </div>
        <div v-else-if="d.kind === 'catastrophicInjury'" class="actions">
          <button class="btn" :disabled="store.busy" @click="store.dismissDecision(d.id)">Acknowledge</button>
        </div>
        <div v-else-if="d.kind === 'relocationAdvice'" class="actions">
          <button class="btn" @click="router.push({ name: 'location', params: { teamId: String(d.refs.teamId) }, query: { city: String(d.refs.cityId) } })">Review</button>
          <button class="btn" :disabled="store.busy" @click="store.dismissDecision(d.id)">Not Now</button>
        </div>
        <div v-else-if="d.kind === 'expansionBid'" class="actions">
          <button class="btn" @click="router.push({ name: 'expansion-setup', query: { city: String(d.refs.cityId) } })">Review</button>
          <button class="btn" :disabled="store.busy" @click="store.dismissDecision(d.id)">Not Now</button>
        </div>
        <div v-else-if="d.kind === 'expansionProtect'" class="actions">
          <button class="btn" :class="{ go: d.id === firstRequired }" @click="router.push({ name: 'expansion-protect' })">Choose</button>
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
          <li><span>Founded</span><span>{{ store.userFranchise.establishedYear ?? store.userFranchise.foundedYear }}</span></li>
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

    <!-- The season so far: the latest results, then this week's schedule (standings have their own screen). -->
    <section v-if="lastWeek.length" class="panel">
      <h2>Latest results</h2>
      <p class="hint">Tap a game to see it.</p>
      <ul class="details">
        <li v-for="r in lastWeek" :key="r.id" class="result" :class="{ mine: r.mine }" role="button" tabindex="0" @click="router.push({ name: 'game-day', params: { gameId: r.id } })" @keydown.enter="router.push({ name: 'game-day', params: { gameId: r.id } })">
          <span>{{ r.away }} at {{ r.home }}{{ r.neutral ? ' (neutral)' : '' }}</span>
          <span>{{ r.awayScore }}-{{ r.homeScore }}{{ r.ot ? ' OT' : '' }}</span>
        </li>
      </ul>
    </section>
    <section v-if="weekGames.length" class="panel">
      <h2>{{ thisWeek }}</h2>
      <ul class="details">
        <li v-for="x in weekGames" :key="x.id" :class="{ mine: x.mine }">
          <span>{{ x.away }} at {{ x.home }}{{ x.neutral ? ' (neutral)' : '' }}</span>
          <span>{{ x.played ? x.score : '' }}</span>
        </li>
      </ul>
    </section>

    <!-- Advance controls. They live with the content rather than in a confirm bar, so all of them fit. -->
    <section class="panel controls">
      <template v-if="weeksLeft > 0">
        <button class="btn primary" :class="{ go: !firstRequired }" :disabled="store.busy" @click="go({ kind: 'playWeek' })">Play {{ thisWeek }}</button>
        <button v-if="severalWeeks" class="btn" :disabled="store.busy" @click="playWeeks(severalWeeks)">Play Next {{ severalWeeks }} Weeks</button>
        <button v-if="dev.on" class="btn" :disabled="store.busy" @click="go({ kind: 'simWeek' })">Simulate {{ thisWeek }}</button>
        <button v-if="dev.on && weeksLeft > 1" class="btn" :disabled="store.busy" @click="go({ kind: 'weeks', count: weeksLeft })">
          Simulate {{ weeksLeft }} {{ weeksWord(clock.phase, weeksLeft) }}
        </button>
      </template>
      <button v-if="g.review && !campReview" class="btn" @click="router.push({ name: 'review' })">{{ g.review.title }}</button>
      <button v-if="campReview" class="btn" @click="router.push({ name: 'training-camp' })">Training Camp Review</button>
      <button v-if="seasonAwards" class="btn" @click="router.push({ name: 'awards' })">{{ seasonAwards }} Awards</button>
      <button v-if="detailsGame" class="btn" @click="router.push({ name: 'game-day', params: { gameId: detailsGame } })">Game Details</button>
      <!-- One step at a time (Jeff, Dec 28); green when there are no games to play first. -->
      <button v-if="canSkipAhead" class="btn" :class="{ primary: !weeksLeft, go: !weeksLeft && !firstRequired }" :disabled="store.busy" @click="moveOn">{{ nextLabel }}</button>
    </section>
    <HireDialog :decision-id="hiringFor" @close="closeHiring" />
    <PersonnelDialog :decision-id="choosingFor" @close="choosingFor = null" />
  </ManagementFrame>
</template>

<style scoped>
.controls { display: grid; gap: 8px; }
.attention { scroll-margin-top: 96px; } /* clear of the pinned banner */
.notice { margin: 0 0 10px; padding: 6px 8px; border: 1px solid var(--accent); color: var(--accent); font-size: 13px; }
.mine { color: var(--accent); }
.result { cursor: pointer; }
.decision + .decision { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line, rgba(255, 255, 255, 0.15)); }
.decision p { margin: 0 0 8px; line-height: 1.4; }
.tag { margin-left: 6px; font-size: 12px; }
.tag .muted { opacity: 0.7; }
.tag .required { color: var(--bad); font-weight: bold; }
.actions { display: grid; gap: 8px; }
.hint { font-size: 12px; opacity: 0.8; }
</style>
