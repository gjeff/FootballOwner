<script setup lang="ts">
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '@/stores/game'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { provideAccordion } from '@/components/ui/accordion'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import FinanceHistoryChart, { type HistoryPoint } from '@/components/charts/FinanceHistoryChart.vue'
import TrendChart, { type TrendPoint } from '@/components/charts/TrendChart.vue'
import MultiTrendChart, { type MultiTrendPoint, type MultiTrendSeries } from '@/components/charts/MultiTrendChart.vue'
import PopulationBar from '@/components/charts/PopulationBar.vue'
import BreakdownSection from './BreakdownSection.vue'
import { seasonPlayed } from '@/engine/finance/ledger'
import { settlementShares } from '@/engine/finance/league/shares'
import { sum } from '@/engine/finance/projection'
import { stadiumDebt } from '@/engine/stadium/loans'
import { isDistressed } from '@/engine/finance/credit'
import { priceLevel } from '@/engine/finance/economy'
import { leagueAgreementEnds } from '@/engine/finance/league/media'
import { teamFullName } from '@/engine/league/teamNames'
import { averageHappiness } from '@/engine/labor/happiness'
import { laborConcerns } from '@/engine/labor/relations'
import { audienceFromRecord, nationAudience, type AudienceCounts } from '@/engine/world/popularity'
import { footballPulls, leaguePulls } from '@/engine/world/pulls'
import PopularityPulls from '@/components/progress/PopularityPulls.vue'
import { CREDIT_RATINGS, type CreditRating } from '@/types/finance'
import {
  LEAGUE_EXPENSE_CATEGORIES,
  LEAGUE_REVENUE_CATEGORIES,
  type DistributionMethod,
  type LeagueMediaOpportunity,
  type LeagueMediaProposal,
} from '@/types/league'
import { formatDate, formatMoney, formatPercent } from '@/utils/format'
import { band, LABOR_CONCERN_LABELS, LEAGUE_EXPENSE_LABELS, LEAGUE_NOTES, LEAGUE_REVENUE_LABELS, MEDIA_LABELS } from './labels'

const game = useGameStore()
// Arriving from the Overview's "Review Offer": open that offer's dialog, then drop the query
// so coming back to this screen later doesn't reopen it.
const route = useRoute()
const router = useRouter()
const reviewId = typeof route.query.review === 'string' ? route.query.review : null
if (reviewId) void router.replace({ query: {} })
const lf = computed(() => game.leagueFinances)
const proj = computed(() => game.leagueProjection)
const year = computed(() => game.year ?? 0)
const editable = computed(() => game.phase === 'StartOfLeagueYear')

// ---- Sections: one open at a time, like the other finance screens ----

const SECTIONS = [
  { id: 'performance', label: 'League financial performance' },
  { id: 'popularity', label: 'Popularity' },
  { id: 'marketing', label: 'Marketing & education' },
  { id: 'media', label: 'League media agreements' },
  { id: 'finances', label: 'Revenue & expenses' },
  { id: 'health', label: 'Franchise financial health' },
  { id: 'history', label: 'Historical financial performance' },
  { id: 'players', label: 'Player & labor relations' },
] as const

// Every proposal on the table, across all media types.
const pendingMedia = computed(() => lf.value?.media.opportunities.reduce((n, o) => n + o.proposals.length, 0) ?? 0)
// A decision waiting in the required workflow opens itself.
provideAccordion(editable.value && pendingMedia.value ? 'media' : 'performance')

// ---- Headline ----

const teams = computed(() => game.state?.franchises ?? [])
const values = computed(() => teams.value.map((t) => game.state?.finances[t.id]?.franchiseValue ?? 0))
const combined = computed(() => values.value.reduce((a, b) => a + b, 0))
const average = computed(() => (values.value.length ? Math.round(combined.value / values.value.length) : 0))
const nowLevel = computed(() => (game.state ? priceLevel(game.state, year.value) : 1))
/** A past amount in this year's dollars. */
const real = (amount: number, level: number) => (level > 0 ? (amount * nowLevel.value) / level : amount)

/** Latest completed year against the one before it, both in today's dollars. */
function yoy(pick: (r: { combinedValue: number; averageValue: number }) => number) {
  const h = lf.value?.history ?? []
  const last = h.at(-1)
  const prev = h.at(-2)
  if (!last || !prev) return null
  const a = real(pick(last), last.priceLevel)
  const b = real(pick(prev), prev.priceLevel)
  return b > 0 ? a / b - 1 : null
}
const combinedChange = computed(() => yoy((r) => r.combinedValue))
const averageChange = computed(() => yoy((r) => r.averageValue))
const signedPct = (v: number) => `${v >= 0 ? '+' : ''}${formatPercent(v, 1)}`

const totalDistribution = computed(() => Object.values(proj.value?.distributions ?? {}).reduce((a, b) => a + b, 0))
const myDistribution = computed(() => (game.state ? (proj.value?.distributions[game.state.userFranchiseId] ?? 0) : 0))

// ---- Performance ----

const net = (r: Record<string, number>, e: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0) - Object.values(e).reduce((a, b) => a + b, 0)
/** What the league holds from the games played so far; null before the season starts and once the year is paid out. */
const held = computed(() => (lf.value && !lf.value.closed && game.state && seasonPlayed(game.state) > 0 ? (proj.value?.toDate.net ?? 0) : null))

const performanceHistory = computed<HistoryPoint[]>(() => {
  const l = lf.value
  const p = proj.value
  if (!l) return []
  const done: HistoryPoint[] = l.history.slice(-7).map((r) => ({
    year: r.year,
    revenue: Object.values(r.revenue).reduce((a, b) => a + b, 0),
    expenses: Object.values(r.expenses).reduce((a, b) => a + b, 0),
    profit: r.net,
  }))
  if (!l.closed && p) done.push({ year: l.year, revenue: p.totals.revenue, expenses: p.totals.expenses, profit: p.totals.net, projected: true })
  return done
})

// ---- Preferences ----

const marketingText = computed(() =>
  band(lf.value?.marketing ?? 50, [
    'Next to no promotion. Interest in the league will fade.',
    'Light promotion. Expect a little slippage.',
    'Standard promotion. Keeps the league in the public eye.',
    'Heavy promotion. Builds interest over time.',
    'Blanket promotion. Expensive, with diminishing returns.',
  ]),
)
const educationText = computed(() =>
  band(lf.value?.footballEducation ?? 0, [
    'No investment in football education.',
    'A token investment.',
    'A steady investment in the game\'s future.',
    'A major investment.',
    'Everything the league can spare.',
  ]),
)

/** Marketing strength: 1 = a standard budget's reach. */
function reachLabel(strength: number) {
  if (strength >= 1.3) return 'Far-reaching, at a premium'
  if (strength >= 1.1) return 'Wider than standard'
  if (strength > 0.9) return 'Standard'
  if (strength > 0.7) return 'Narrower than standard'
  return 'Barely noticed'
}

/** Change since the previous League Year's close. */
const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`

// ---- Popularity: all from the world's demographics ----

const nation = computed(() => {
  const s = game.state
  const id = s ? Object.keys(s.world.nations)[0] : undefined
  return s && id ? { name: s.world.nations[id]!.name, audience: nationAudience(s.world, id) } : null
})
/** League fans among football fans; football fans in the population. */
const leagueShare = (a: AudienceCounts) => (a.football > 0 ? a.league / a.football : 0)
const sportShare = (a: AudienceCounts) => (a.population > 0 ? a.football / a.population : 0)
/** Last year's record: the history's latest entry is this year's. */
const lastYearAudience = computed(() => {
  const rec = game.state?.world.history.at(-2)
  return rec ? audienceFromRecord(rec) : null
})
/** Why each is rising or falling (Jeff, Dec 31). */
const leagueWhy = () => (game.state ? leaguePulls(game.state) : { good: [], bad: [] })
const footballWhy = () => (game.state ? footballPulls(game.state) : { good: [], bad: [] })
/** League fans now versus last year, as a percent change; null in the league's first year. */
const leagueFanChange = computed(() => {
  const now = nation.value?.audience.league
  const before = lastYearAudience.value?.league
  return now !== undefined && before ? (now - before) / before : null
})
function pointChange(now: number, before: number | undefined) {
  if (before === undefined) return null
  const d = (now - before) * 100
  return `${d >= 0 ? '+' : ''}${d.toFixed(1)} pts`
}

const DISTRIBUTION_LABELS: Record<DistributionMethod, string> = {
  equal: 'Equal distribution',
  revenue: 'By franchise revenue',
  value: 'By franchise value',
  inverseValue: 'By value, least valuable first',
  wins: 'By previous-season wins',
  inverseRevenue: 'Financial Assistance',
  inverseWins: 'Inverse previous-season wins',
}
/** How this year's result is heading to be split: Value and Financial Assistance share a loss the other way round. */
const splitNow = computed(() => (game.state && lf.value ? settlementShares(game.state, lf.value, proj.value?.totals.net ?? 0) : {}))
const myShare = computed(() => (game.state ? (splitNow.value[game.state.userFranchiseId] ?? 0) : 0))

// ---- Media ----

const reviewing = ref<LeagueMediaOpportunity | null>(
  (editable.value && lf.value?.media.opportunities.find((o) => o.id === reviewId)) || null,
)
const activeDeals = computed(() => (lf.value?.media.agreements ?? []).filter((a) => a.startYear <= year.value && leagueAgreementEnds(a) >= year.value))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const perTeam = (p: LeagueMediaProposal) => formatMoney(Math.round(p.annualAmount / Math.max(teams.value.length, 1)))

async function respond(proposalId: string | null) {
  const opp = reviewing.value
  reviewing.value = null
  if (opp) await game.respondToLeagueMediaOffer(opp.id, proposalId)
}

// ---- Breakdown ----

const revenueKeys = computed(() => LEAGUE_REVENUE_CATEGORIES.filter((k) => proj.value && (proj.value.revenue[k].projected !== 0 || k === 'sponsorship')))
const expenseKeys = computed(() => LEAGUE_EXPENSE_CATEGORIES.filter((k) => proj.value && proj.value.expenses[k].projected !== 0))

// ---- Franchise health ----

interface HealthRow {
  id: string
  name: string
  value: number
  /** Operating revenue: money from the league is a result of sharing it, not a reason for it. */
  revenue: number
  profit: number
  cash: number
  debt: number
  rating: CreditRating
  projectedRating: CreditRating
  share: number
  mine: boolean
}

const healthRows = computed<HealthRow[]>(() => {
  const s = game.state
  if (!s) return []
  return s.franchises.flatMap((t) => {
    const f = s.finances[t.id]
    const p = game.franchiseProjections[t.id]
    if (!f) return []
    const last = f.history.at(-1)
    return [{
      id: t.id,
      name: teamFullName(t),
      value: f.franchiseValue,
      revenue: f.closed ? (last ? sum(last.revenue) - last.revenue.league : 0) : (p ? p.totals.revenue - p.revenue.league.projected : 0),
      profit: f.closed ? (last?.profit ?? 0) : (p?.totals.profit ?? 0),
      cash: p?.cashToDate ?? f.cash,
      debt: Math.max(0, -(p?.cashToDate ?? f.cash)) + stadiumDebt(f),
      rating: f.creditRating,
      projectedRating: p?.projectedRating ?? f.creditRating,
      share: splitNow.value[t.id] ?? 0,
      mine: t.id === s.userFranchiseId,
    }]
  })
})

const ratingIndex = (r: CreditRating) => CREDIT_RATINGS.indexOf(r)
const healthColumns: Column<HealthRow>[] = [
  { key: 'name', label: 'Franchise', initial: 'asc', value: (r) => r.name },
  { key: 'value', label: 'Value', initial: 'desc', numeric: true, value: (r) => r.value, format: (r) => formatMoney(r.value) },
  // What revenue sharing takes from and distributions can go by (Jeff, Dec 29).
  { key: 'revenue', label: 'Revenue', initial: 'desc', numeric: true, value: (r) => r.revenue, format: (r) => formatMoney(r.revenue) },
  {
    key: 'profit', label: 'Profit', initial: 'desc', numeric: true, value: (r) => r.profit, format: (r) => formatMoney(r.profit),
    cellClass: (r) => (r.profit < 0 ? 'bad' : ''),
  },
  { key: 'cash', label: 'Cash', initial: 'desc', numeric: true, value: (r) => r.cash, format: (r) => formatMoney(r.cash), cellClass: (r) => (r.cash < 0 ? 'bad' : '') },
  { key: 'debt', label: 'Debt', initial: 'asc', numeric: true, value: (r) => r.debt, format: (r) => formatMoney(r.debt) },
  {
    key: 'rating', label: 'Credit', initial: 'asc', value: (r) => ratingIndex(r.rating),
    format: (r) => (r.projectedRating !== r.rating ? `${r.rating} → ${r.projectedRating}` : r.rating),
    cellClass: (r) => (isDistressed(r.rating) || isDistressed(r.projectedRating) ? 'bad' : ''),
  },
  { key: 'share', label: 'Dist.', initial: 'desc', numeric: true, value: (r) => r.share, format: (r) => formatPercent(r.share, 1) },
]
const struggling = computed(() => healthRows.value.filter((r) => isDistressed(r.projectedRating) || r.profit < 0).length)

// ---- Historical ----

const valueHistory = (pick: (r: { combinedValue: number; averageValue: number }) => number) =>
  (lf.value?.history ?? []).map<TrendPoint>((r) => ({ year: r.year, value: Math.round(real(pick(r), r.priceLevel)) }))
const combinedHistory = computed(() => valueHistory((r) => r.combinedValue))
const averageHistory = computed(() => valueHistory((r) => r.averageValue))

// ---- Labor ----

const labor = computed(() => lf.value?.labor ?? null)
const lastRecord = computed(() => lf.value?.history.at(-1))
const averageHappinessNow = computed(() => Math.round(game.state ? averageHappiness(game.state.players) : 50))
const relationsStatus = computed(() => band(labor.value?.relations ?? 50, ['Hostile', 'Poor', 'Fair', 'Good', 'Excellent']))
const happinessStatus = computed(() => band(averageHappinessNow.value, ['Very unhappy', 'Unhappy', 'Content', 'Happy', 'Very happy']))
const powerStatus = computed(() => band(labor.value?.bargainingPower ?? 0, ['Very weak', 'Weak', 'Moderate', 'Strong', 'Very strong']))
// Relations and happiness only move at year end, so today's values are the latest record's
// (or would be, mid-year): their change is always against the record before it.
const priorRecord = computed(() => lf.value?.history.at(-2))
const relationsChange = computed(() => {
  const b = priorRecord.value?.labor.relations
  return labor.value && b !== undefined ? Math.round((labor.value.relations - b) * 10) / 10 : null
})
const happinessChange = computed(() => {
  const b = priorRecord.value?.labor.averageHappiness
  return b !== undefined ? Math.round(averageHappinessNow.value - b) : null
})
const shareNow = computed(() => (lf.value?.closed ? (lastRecord.value?.playerRevenueShare ?? null) : (proj.value?.labor.playerRevenueShare ?? null)))
const laborNow = computed(() => {
  if (lf.value?.closed && lastRecord.value) return { salaries: lastRecord.value.playerSalaries, revenue: lastRecord.value.consolidatedRevenue }
  return { salaries: proj.value?.labor.playerSalaries ?? 0, revenue: proj.value?.labor.consolidatedRevenue ?? 0 }
})
const shareChange = computed(() => {
  const b = (lf.value?.closed ? priorRecord.value : lastRecord.value)?.playerRevenueShare
  return shareNow.value !== null && b != null ? shareNow.value - b : null
})
const concerns = computed(() => (game.state ? laborConcerns(game.state) : []))

// All three are on a 0-100 scale, so they share one axis unscaled.
const laborTrends = computed<MultiTrendSeries[]>(() => {
  const h = (lf.value?.history ?? []).slice(-20)
  const share: MultiTrendPoint[] = h.filter((r) => r.playerRevenueShare !== null).map((r) => ({ year: r.year, value: (r.playerRevenueShare ?? 0) * 100 }))
  if (lf.value && !lf.value.closed && shareNow.value !== null) share.push({ year: lf.value.year, value: shareNow.value * 100, projected: true })
  return [
    { label: 'Salary share', color: 'var(--chart-1)', points: share, format: (v) => `${v.toFixed(1)}%` },
    { label: 'Happiness', color: 'var(--chart-2)', points: h.map((r) => ({ year: r.year, value: r.labor.averageHappiness })), format: (v) => v.toFixed(0) },
    { label: 'Labor relations', color: 'var(--chart-3)', points: h.map((r) => ({ year: r.year, value: r.labor.relations })), format: (v) => v.toFixed(0) },
  ]
})

</script>

<template>
  <ManagementFrame screen="league-finances">
  <div v-if="lf && proj" class="league">
    <!-- Headline: always visible -->
    <section class="overview">
      <div class="panel tile">
        <span class="label">Combined value</span>
        <span class="value">{{ formatMoney(combined) }}</span>
        <span v-if="combinedChange !== null" class="sub" :class="combinedChange < 0 ? 'bad' : 'good'">{{ signedPct(combinedChange) }} real, last year</span>
      </div>
      <div class="panel tile">
        <span class="label">Average value</span>
        <span class="value">{{ formatMoney(average) }}</span>
        <span v-if="averageChange !== null" class="sub" :class="averageChange < 0 ? 'bad' : 'good'">{{ signedPct(averageChange) }} real, last year</span>
      </div>
      <div class="panel tile">
        <!-- It builds up as games are played and is all paid out at year end (Jeff, Dec 29: it always read $0). -->
        <template v-if="held === null && lastRecord">
          <span class="label">{{ lastRecord.net < 0 ? `Teams covered, ${lastRecord.year}` : `Paid to teams, ${lastRecord.year}` }}</span>
          <span class="value" :class="{ bad: lastRecord.net < 0 }">{{ formatMoney(Math.abs(lastRecord.net)) }}</span>
          <span class="sub">Cash builds up again during the season</span>
        </template>
        <template v-else>
          <span class="label">League {{ (held ?? 0) < 0 ? 'debt' : 'cash' }} so far</span>
          <span class="value" :class="{ bad: (held ?? 0) < 0 }">{{ formatMoney(Math.abs(held ?? 0)) }}</span>
          <span class="sub">{{ held === null ? 'Builds up during the season' : (held < 0 ? 'Split among the teams at year end' : 'Paid out to the teams at year end') }}</span>
        </template>
      </div>
      <div class="panel tile">
        <span class="label">{{ lf.closed ? 'Distribution' : 'Projected distribution' }}</span>
        <span class="value" :class="totalDistribution < 0 ? 'bad' : 'good'">{{ formatMoney(lf.closed ? (lf.history.at(-1)?.net ?? 0) : totalDistribution) }}</span>
        <span v-if="!lf.closed" class="sub">Yours: {{ formatMoney(myDistribution) }}</span>
      </div>
    </section>

    <CollapsibleSection v-for="section in SECTIONS" :id="section.id" :key="section.id" :title="section.label">
      <template #tags>
        <span v-if="section.id === 'media' && pendingMedia && editable" class="tag">{{ pendingMedia }} offer{{ pendingMedia === 1 ? '' : 's' }}</span>
        <span v-if="section.id === 'health' && struggling" class="tag">{{ struggling }} struggling</span>
        <span v-if="section.id === 'popularity' && leagueFanChange !== null" class="tag" :class="{ good: leagueFanChange > 0, bad: leagueFanChange < 0 }">
          {{ leagueFanChange > 0 ? '+' : '' }}{{ formatPercent(leagueFanChange, 1) }} fans
        </span>
      </template>

      <!-- Performance -->
      <template v-if="section.id === 'performance'">
        <table class="summary">
          <thead><tr><th /><th>So far</th><th>Projected</th></tr></thead>
          <tbody>
            <tr><td>League revenue</td><td>{{ formatMoney(proj.toDate.revenue) }}</td><td>{{ formatMoney(proj.totals.revenue) }}</td></tr>
            <tr><td>League expenses</td><td>{{ formatMoney(proj.toDate.expenses) }}</td><td>{{ formatMoney(proj.totals.expenses) }}</td></tr>
            <tr class="strong">
              <td>Net result</td>
              <td :class="{ bad: proj.toDate.net < 0 }">{{ formatMoney(proj.toDate.net) }}</td>
              <td :class="{ bad: proj.totals.net < 0 }">{{ formatMoney(proj.totals.net) }}</td>
            </tr>
          </tbody>
        </table>
        <FinanceHistoryChart v-if="performanceHistory.length" :points="performanceHistory" net-label="Net result" />
        <p class="hint">
          The league keeps nothing. Its whole result, surplus or deficit, is split among the franchises at year end.
          Revenue includes revenue sharing paid in by the franchises.
        </p>
      </template>

      <!-- Popularity -->
      <template v-else-if="section.id === 'popularity'">
        <template v-if="nation">
          <PopulationBar
            :title="nation.name"
            :population="nation.audience.population"
            remainder="Not sports fans"
            :levels="[
              { label: 'Sports fans', value: nation.audience.sports },
              { label: 'Football fans', value: nation.audience.football },
              { label: 'League fans', value: nation.audience.league },
            ]"
          />
          <ul class="details">
            <li>
              <span>Football interest</span>
              <span>{{ formatPercent(sportShare(nation.audience), 1) }}
                <small v-if="lastYearAudience">({{ pointChange(sportShare(nation.audience), sportShare(lastYearAudience)) }})</small></span>
            </li>
            <li>
              <span>League following</span>
              <span>{{ formatPercent(leagueShare(nation.audience), 1) }}
                <small v-if="lastYearAudience">({{ pointChange(leagueShare(nation.audience), leagueShare(lastYearAudience)) }})</small></span>
            </li>
          </ul>
          <PopularityPulls title="League following" :read="leagueWhy" />
          <PopularityPulls title="Football interest" :read="footballWhy" />
          <button class="btn small history" @click="router.push({ name: 'progress', query: { view: 'popularity', show: 'league' } })">See Popularity History</button>
        </template>
      </template>

      <!-- Marketing -->
      <template v-else-if="section.id === 'marketing'">
        <SettingSlider
          label="League marketing budget"
          :description="marketingText"
          :model-value="lf.marketing"
          low-label="Minimal"
          mid-label="Recommended"
          high-label="Heavy"
          :disabled="!editable"
          disabled-note="Set at the Start of League Year."
          @update:model-value="game.setLeagueMarketingBudget($event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li><span>Recommended budget</span><span>{{ formatMoney(proj.marketing.recommended) }}</span></li>
          <li class="strong"><span>Annual cost</span><span>{{ formatMoney(proj.marketing.annualCost) }}</span></li>
          <li><span>Reach</span><span>{{ reachLabel(proj.marketing.strength) }}</span></li>
        </ul>
        <p class="hint">
          Marketing turns football fans into league fans and helps keep the ones you have, with diminishing returns.
          It works alongside media exposure and good football, not instead of them.
        </p>
        <SettingSlider
          label="Football Education"
          :description="educationText"
          :model-value="lf.footballEducation"
          low-label="None"
          high-label="Maximum"
          :disabled="!editable"
          disabled-note="Set at the Start of League Year."
          @update:model-value="game.setFootballEducation($event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li class="strong"><span>Annual cost</span><span>{{ formatMoney(proj.education.annualCost) }}</span></li>
          <li><span>Share of league revenue</span><span>{{ formatPercent(proj.education.revenueShare, 1) }}</span></li>
        </ul>
        <p class="hint">A long-term investment in teaching and promoting the game. Its effects are still to come.</p>

      </template>

      <!-- Media -->
      <template v-else-if="section.id === 'media'">
        <ul v-if="editable && lf.media.opportunities.length" class="opps">
          <li v-for="opp in lf.media.opportunities" :key="opp.id" class="opp">
            <div>
              <strong>{{ opp.headline }}</strong>
              <p class="hint">{{ opp.proposals.length }} proposal{{ opp.proposals.length === 1 ? '' : 's' }}. Unanswered proposals lapse when the Start of League Year ends.</p>
            </div>
            <button class="btn small primary" @click="reviewing = opp">Review</button>
          </li>
        </ul>
        <h3 class="sub-head">Active agreements</h3>
        <ul v-if="activeDeals.length" class="details">
          <li v-for="a in activeDeals" :key="a.id">
            <span>{{ a.organization }} <small>· {{ MEDIA_LABELS[a.category] }}{{ a.exclusive ? ' · exclusive' : '' }}</small></span>
            <span>{{ formatMoney(a.annualAmount) }} <small>to {{ leagueAgreementEnds(a) }}</small></span>
          </li>
        </ul>
        <p v-else class="hint">None. League-wide media deals become possible as radio, television and later media arrive.</p>
      </template>

      <!-- Revenue & expenses -->
      <template v-else-if="section.id === 'finances'">
        <BreakdownSection kind="revenue" :keys="revenueKeys" :labels="LEAGUE_REVENUE_LABELS" :lines="proj.revenue" :notes="LEAGUE_NOTES" />
        <BreakdownSection kind="expenses" :keys="expenseKeys" :labels="LEAGUE_EXPENSE_LABELS" :lines="proj.expenses" :notes="LEAGUE_NOTES" />
        <p class="hint">The year-end distribution settles the balance; it isn't an expense. Categories that don't apply yet are hidden.</p>
        <h3 class="sub-head">Current financial policies</h3>
        <ul class="details">
          <li><span>Franchise revenue sharing</span><span>{{ formatPercent(lf.revenueSharing) }}</span></li>
          <li><span>Distribution method</span><span>{{ DISTRIBUTION_LABELS[lf.distributionMethod] }}</span></li>
          <li><span>Your distribution share</span><span>{{ formatPercent(myShare, 2) }}</span></li>
        </ul>
        <p class="hint">{{ lf.revenueSharing > 0 ? `Each team pays ${formatPercent(lf.revenueSharing)} of what it earns itself into the league. ` : '' }}The league adds its own income, pays its bills and splits what is left by the distribution method. These change only in League Rules, under Financial Rules, where each one is explained.</p>
      </template>

      <!-- Franchise health -->
      <template v-else-if="section.id === 'health'">
        <SortableTable :columns="healthColumns" :rows="healthRows" :row-key="(r) => r.id" :highlight="(r) => r.mine" default-sort="name" />
        <p class="hint">
          {{ lf.closed ? 'Actual' : 'Projected' }} revenue and profit for {{ lf.year }}. Revenue is what a franchise earns itself, before money from the league: revenue sharing takes its cut of it. Credit shows today's rating and where it's heading.
          Losing money isn't failure; ending a year at D is. Tap a column to sort.
        </p>
      </template>

      <!-- History -->
      <template v-else-if="section.id === 'history'">
        <template v-if="combinedHistory.length">
          <h3 class="sub-head">Combined franchise value</h3>
          <TrendChart :points="combinedHistory" label="Combined value" :format="(v) => formatMoney(v)" />
          <h3 class="sub-head">Average franchise value</h3>
          <TrendChart :points="averageHistory" label="Average value" :format="(v) => formatMoney(v)" />
          <p class="hint">In {{ year }} dollars, adjusted for inflation.</p>
        </template>
        <p v-else class="hint">No completed years yet.</p>
      </template>

      <!-- Player & labor relations -->
      <template v-else-if="section.id === 'players' && labor">
        <ul class="details">
          <li>
            <span>Labor relations</span>
            <span>{{ Math.round(labor.relations) }} · {{ relationsStatus }}
              <small v-if="relationsChange !== null">({{ signed(relationsChange) }})</small></span>
          </li>
          <li>
            <span>Average player happiness</span>
            <span>{{ averageHappinessNow }} · {{ happinessStatus }}
              <small v-if="happinessChange !== null">({{ signed(happinessChange) }})</small></span>
          </li>
          <li><span>Player bargaining power</span><span>{{ labor.bargainingPower }} · {{ powerStatus }}</span></li>
          <li><span>Players' organization</span><span>{{ labor.collectiveAction ? 'Organized' : 'None' }}</span></li>
          <li v-if="labor.strike" class="strike">
            <span>Strike</span>
            <span>Since {{ formatDate(labor.strike.startedOn) }} · {{ labor.strike.participants }} players · {{ labor.strike.unpaidWeeks }} unpaid weeks</span>
          </li>
          <li v-if="labor.lostTrust.persistent + labor.lostTrust.temporary > 0">
            <span>Lost trust</span>
            <span>−{{ Math.round(labor.lostTrust.persistent + labor.lostTrust.temporary) }} to target relations</span>
          </li>
          <li>
            <span>Player salary share{{ lf.closed ? '' : ' (projected)' }}</span>
            <span>{{ shareNow === null ? 'Unavailable' : formatPercent(shareNow, 1) }}
              <small v-if="shareChange !== null">({{ shareChange >= 0 ? '+' : '' }}{{ (shareChange * 100).toFixed(1) }} pts)</small></span>
          </li>
          <li><span>Total player salaries</span><span>{{ formatMoney(laborNow.salaries) }}</span></li>
          <li><span>League-wide football revenue</span><span>{{ formatMoney(laborNow.revenue) }}</span></li>
        </ul>
        <h3 class="sub-head">Labor concerns</h3>
        <ul v-if="concerns.length" class="concerns">
          <li v-for="c in concerns" :key="c">{{ LABOR_CONCERN_LABELS[c] }}</li>
        </ul>
        <p v-else class="hint">No major concerns.</p>
        <h3 class="sub-head">Last 20 years</h3>
        <MultiTrendChart v-if="laborTrends.some((s) => s.points.length)" :series="laborTrends" />
        <p class="hint">
          <template v-if="!lf.history.length">The chart fills in as seasons are completed; this year is a projection. </template>
          Labor relations is how players feel about the league as a whole; happiness is the average of how each feels about his own situation.
          Salary share is all player salaries over all league-wide football revenue, before revenue sharing and distributions.
        </p>
      </template>
    </CollapsibleSection>

    <!-- Looks like a section, but opens its own screen. -->
    <button type="button" class="panel section link" @click="router.push({ name: 'league-expansion' })">
      <span>Expansion &amp; Relocation</span>
    </button>


    <!-- League media proposals -->
    <PixelDialog :open="reviewing !== null" :title="reviewing?.headline ?? ''" @close="reviewing = null">
      <template v-if="reviewing">
        <p class="hint">{{ reviewing.blurb }}</p>
        <div v-for="p in reviewing.proposals" :key="p.id" class="offer">
          <strong>{{ p.organization }}</strong>
          <span class="amount">{{ formatMoney(p.annualAmount) }} / year</span>
          <ul class="details">
            <li><span>Per franchise</span><span>about {{ perTeam(p) }}</span></li>
            <li><span>Duration</span><span>{{ p.duration }} years</span></li>
            <li><span>Exclusive</span><span>{{ p.exclusive ? 'Yes' : 'No' }}</span></li>
            <li><span>Popularity benefit</span><span>{{ cap(p.popularity) }}</span></li>
          </ul>
          <p v-if="p.exclusive" class="hint">
            No franchise may sign a new local {{ MEDIA_LABELS[reviewing.category].toLowerCase() }} deal while it runs.
            Pending local offers are withdrawn; signed ones run out their term.
          </p>
          <button class="btn small primary" @click="respond(p.id)">Accept</button>
        </div>
      </template>
      <template #footer>
        <button class="btn" @click="respond(null)">Decline all</button>
        <button class="btn" @click="reviewing = null">Decide later</button>
      </template>
    </PixelDialog>

  </div>
  <section v-else class="panel"><p>The league's books open at the next Start of League Year.</p></section>
  </ManagementFrame>
</template>

<style scoped>
.history { margin-top: 10px; }
.league { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }

.overview { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (min-width: 720px) { .overview { grid-template-columns: repeat(4, 1fr); } }
.tile { display: grid; gap: 2px; align-content: start; }
.tile .label { font-size: 11px; text-transform: uppercase; opacity: 0.75; }
.tile .value { font-size: 20px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.tile .value.good { color: var(--good); }
.tile .value.bad { color: var(--bad); }
.tile .sub { font-size: 11px; opacity: 0.85; }

.section[open] { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }

/* The expansion link wears the section look but navigates. */
.section.link {
  display: flex; justify-content: space-between; align-items: center; min-height: 28px; width: 100%;
  border: 0; font: inherit; color: var(--accent); font-weight: bold; text-transform: uppercase; text-align: left; cursor: pointer;
}
.section.link::after { content: '▸'; }

.tag { margin-left: 8px; color: var(--ink); font-weight: normal; font-size: 12px; text-transform: none; opacity: 0.8; }
.tag.good { color: var(--good); }
.tag.bad { color: var(--bad); }
.hint { margin: 0; font-size: 12px; opacity: 0.7; line-height: 1.4; }
.sub-head { margin: 8px 0 0; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.details small { opacity: 0.7; }
.details .strong { font-weight: bold; }
.concerns { margin: 0; padding-left: 18px; display: grid; gap: 4px; font-size: 13px; }
.live { margin: 0; padding: 8px; background: var(--shadow); font-size: 13px; }

.summary { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.summary th { font-size: 11px; text-transform: uppercase; opacity: 0.75; font-weight: normal; text-align: right; }
.summary td { padding: 3px 0; text-align: right; }
.summary td:first-child { text-align: left; }
.summary .strong td { font-weight: bold; border-top: 1px solid var(--shadow); }

.opps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.opp { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px; background: var(--shadow); }
.opp .hint { margin-top: 2px; }
.offer { display: grid; gap: 6px; padding: 8px; background: var(--shadow); }
.offer .amount { font-size: 16px; color: var(--accent); }
.offer .btn { justify-self: end; }

.actions { display: grid; }
.good { color: var(--good); }
.bad { color: var(--bad); }
</style>
