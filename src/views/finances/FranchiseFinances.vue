<script setup lang="ts">
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import { computed, nextTick, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import FinanceHistoryChart, { type HistoryPoint } from '@/components/charts/FinanceHistoryChart.vue'
import PopulationBar from '@/components/charts/PopulationBar.vue'
import BreakdownSection from './BreakdownSection.vue'
import { CREDIT_DESCRIPTIONS } from '@/data/finance'
import { isDistressed, WORST_RATING } from '@/engine/finance/credit'
import { agreementEnds } from '@/engine/finance/media'
import { stadiumProposals } from '@/engine/finance/edit'
import { getCity } from '@/data/cities'
import { franchiseAudience } from '@/engine/world/popularity'
import { CREDIT_RATINGS, EXPENSE_CATEGORIES, REVENUE_CATEGORIES, type MediaOffer, type MediaOpportunity, type PolicyKey } from '@/types/finance'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'
import { band, EXPENSE_LABELS, MEDIA_LABELS, REVENUE_LABELS } from './labels'

const game = useGameStore()
const fin = computed(() => game.userFinances)
const proj = computed(() => game.userProjection)
const league = computed(() => game.leaguePolicies)
const year = computed(() => game.year ?? 0)

/** Policies are set at the Start of League Year. Other phases show the numbers only. */
const editable = computed(() => game.phase === 'StartOfLeagueYear')

// ---- Overview ----

const profitLabel = computed(() => (fin.value?.closed ? 'Annual profit' : 'Projected profit'))
const distressed = computed(() => (proj.value ? isDistressed(proj.value.projectedRating) : false))

// ---- Sections: one open at a time, like Team Settings ----

interface Section {
  id: string
  label: string
  /** Policy sections only appear where policies can be changed. */
  policy?: boolean
  keys?: PolicyKey[]
}

const SECTIONS: Section[] = [
  { id: 'history', label: 'Financial history' },
  { id: 'fans', label: 'Fan base' },
  { id: 'revenue', label: 'Revenue' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'tickets', label: 'Ticket pricing', policy: true, keys: ['ticketPricing'] },
  { id: 'media', label: 'Local media', policy: true },
  { id: 'players', label: 'Player compensation', policy: true, keys: ['playerCompensation'] },
  { id: 'stadium', label: 'Stadium & facilities', policy: true, keys: ['stadiumFacilities'] },
  { id: 'marketing', label: 'Marketing', policy: true, keys: ['marketing'] },
  { id: 'credit', label: 'Debt & credit' },
]

const sections = computed(() => SECTIONS.filter((s) => editable.value || !s.policy))
const openId = ref<string | null>(distressed.value ? 'credit' : 'history')

function toggle(id: string, e: Event) {
  const opening = openId.value !== id
  openId.value = opening ? id : null
  if (!opening) return
  const el = (e.currentTarget as HTMLElement).closest('details')
  nextTick(() => el?.scrollIntoView({ block: 'nearest' }))
}

// Every offer on the table, across all media types.
const pendingMedia = computed(() => fin.value?.media.opportunities.reduce((n, o) => n + o.offers.length, 0) ?? 0)

// ---- History ----

const history = computed<HistoryPoint[]>(() => {
  const f = fin.value
  const p = proj.value
  if (!f) return []
  const done: HistoryPoint[] = f.history.slice(-7).map((r) => ({
    year: r.year,
    revenue: Object.values(r.revenue).reduce((a, b) => a + b, 0),
    expenses: Object.values(r.expenses).reduce((a, b) => a + b, 0),
    profit: r.profit,
  }))
  if (!f.closed && p) {
    done.push({ year: f.year, revenue: p.totals.revenue, expenses: p.totals.expenses, profit: p.totals.profit, projected: true })
  }
  return done
})

// ---- Policies ----

function setPolicy(key: PolicyKey, v: number) {
  game.setFinancePolicy(key, v)
}

const ticketText = computed(() =>
  band(fin.value?.policies.ticketPricing ?? 50, [
    'Maximize affordability and attendance.',
    'Keep prices below the market to fill the stands.',
    'Balance ticket revenue and attendance.',
    'Charge above the market. Some fans will stay home.',
    'Aggressively pursue premium ticket prices.',
  ]),
)

const compensationText = computed(() =>
  band(fin.value?.policies.playerCompensation ?? 50, [
    'Minimize pay. Prioritize inexpensive players.',
    'Lean toward value over star talent.',
    'Balance player quality, competitive success and cost.',
    'Pay up to attract and keep good players.',
    'Spend whatever it takes to get and keep the best.',
  ]),
)

const facilitiesText = computed(() =>
  band(fin.value?.policies.stadiumFacilities ?? 50, [
    'Bare minimum. Expect facilities to deteriorate.',
    'Below average. Limited maintenance.',
    'Standard upkeep. Generally maintains quality.',
    'Above average. Gradual improvements.',
    'Lavish. Significant improvements at substantial expense.',
  ]),
)

const marketingText = computed(() =>
  band(fin.value?.policies.marketing ?? 50, [
    'Next to no promotion. The local following will fade.',
    'Light promotion. Expect a little slippage.',
    'Standard promotion. Keeps the franchise in the public eye.',
    'Heavy promotion. Builds a following over time.',
    'Blanket promotion. Expensive, with diminishing returns.',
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

// ---- Fan base: the franchise's casual and die-hard fans, from the world's demographics ----

const fanBars = computed(() => {
  const s = game.state
  const team = s?.franchises.find((t) => t.id === s.userFranchiseId)
  if (!s || !team) return []
  const a = franchiseAudience(s.world, s.franchises, team)
  const city = s.world.cities[team.cityId]
  const market = city ? s.world.markets[city.marketId] : undefined
  const nation = market ? s.world.nations[market.nationId] : undefined
  const levels = [
    { key: 'metro', title: `${getCity(team.cityId).name} metro` },
    { key: 'market', title: `Rest of ${market?.name ?? 'the market'}` },
    { key: 'national', title: `Rest of ${nation?.name ?? 'the nation'}` },
  ] as const
  return levels.map(({ key, title }) => {
    const x = a[key]
    return {
      key,
      title,
      population: x.population,
      // Inclusive, each part of the one before: our casual band is our fans less die-hards.
      levels: [
        { label: 'Sports fans', value: x.sports },
        { label: 'Football fans', value: x.football },
        { label: 'League fans', value: x.league },
        { label: 'Casual fans', value: x.casual + x.dieHard, count: x.casual },
        { label: 'Die-hard fans', value: x.dieHard },
      ],
      casual: x.casual,
      dieHard: x.dieHard,
      notes: [
        { label: 'All our fans', value: x.casual + x.dieHard },
        { label: 'League fans with no team', value: x.unaffiliated },
        { label: 'Fans of other teams', value: Math.max(0, x.league - x.unaffiliated - x.casual - x.dieHard) },
      ],
    }
  })
})
const fanTotals = computed(() => fanBars.value.reduce((t, b) => ({ casual: t.casual + b.casual, dieHard: t.dieHard + b.dieHard }), { casual: 0, dieHard: 0 }))

/** Local deals of these types are ruled out by exclusive league agreements. */
const leagueExclusive = computed(() => {
  const lf = game.leagueFinances
  if (!lf) return []
  return lf.media.agreements.filter((a) => a.exclusive && a.startYear <= year.value && a.startYear + a.duration - 1 >= year.value).map((a) => MEDIA_LABELS[a.category])
})

function trendLabel(t: number) {
  if (t >= 1.5) return 'Improving quickly'
  if (t >= 0.3) return 'Slowly improving'
  if (t > -0.3) return 'Holding steady'
  if (t > -2) return 'Slowly deteriorating'
  return 'Deteriorating'
}

// ---- Media ----

const reviewing = ref<MediaOpportunity | null>(null)
const activeDeals = computed(() => (fin.value?.media.agreements ?? []).filter((a) => a.startYear <= year.value && agreementEnds(a) >= year.value))

function offerAmount(o: MediaOffer) {
  if (o.annualAmount > 0) return `${formatMoney(o.annualAmount)} / year`
  if (o.annualAmount < 0) return `Costs ${formatMoney(-o.annualAmount)} / year`
  return 'No payment'
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

async function respond(offerId: string | null) {
  const opp = reviewing.value
  reviewing.value = null
  if (opp) await game.respondToMedia(opp.id, offerId)
}

// ---- Stadium ----

const projectsOpen = ref(false)
const proposals = computed(() => (game.state ? stadiumProposals(game.state, game.state.userFranchiseId) : []))

// ---- Credit ----

const debt = computed(() => Math.max(0, -(fin.value?.cash ?? 0)))
const ratingIndex = (r: string) => CREDIT_RATINGS.indexOf(r as (typeof CREDIT_RATINGS)[number])
</script>

<template>
  <ManagementFrame screen="franchise-finances">
  <div v-if="fin && proj" class="finances">
    <!-- Overview: always visible -->
    <section class="overview">
      <div class="panel tile">
        <span class="label">{{ fin.cash < 0 ? 'Debt' : 'Cash balance' }}</span>
        <span class="value" :class="{ bad: fin.cash < 0 }">{{ formatMoney(Math.abs(fin.cash)) }}</span>
      </div>
      <div class="panel tile">
        <span class="label">{{ profitLabel }}</span>
        <span class="value" :class="proj.totals.profit < 0 ? 'bad' : 'good'">{{ formatMoney(proj.totals.profit) }}</span>
      </div>
      <div class="panel tile">
        <span class="label">Franchise value</span>
        <span class="value">{{ formatMoney(fin.franchiseValue) }}</span>
      </div>
      <div class="panel tile">
        <span class="label">Credit rating</span>
        <span class="value" :class="{ bad: isDistressed(fin.creditRating) }">{{ fin.creditRating }}</span>
        <span v-if="!fin.closed && proj.projectedRating !== fin.creditRating" class="sub">
          heading {{ ratingIndex(proj.projectedRating) < ratingIndex(fin.creditRating) ? '▲' : '▼' }} {{ proj.projectedRating }}
        </span>
      </div>
    </section>

    <section v-if="distressed && !fin.closed" class="panel warning" role="alert">
      <strong>⚠ Severe financial distress</strong>
      <p>
        If the year ended today your credit rating would be {{ proj.projectedRating }}.
        Finish the league year at {{ WORST_RATING }} with debt still owed and you lose the franchise.
      </p>
    </section>

    <details
      v-for="section in sections"
      :key="section.id"
      class="panel section"
      :open="openId === section.id"
    >
      <summary @click.prevent="toggle(section.id, $event)">
        <span>
          {{ section.label }}
          <span v-if="section.id === 'media' && pendingMedia" class="tag">{{ pendingMedia }} offer{{ pendingMedia === 1 ? '' : 's' }}</span>
        </span>
      </summary>

      <!-- History -->
      <template v-if="section.id === 'fans'">
        <ul class="details">
          <li><span>Casual fans</span><span>{{ formatNumber(fanTotals.casual) }}</span></li>
          <li><span>Die-hard fans</span><span>{{ formatNumber(fanTotals.dieHard) }}</span></li>
        </ul>
        <PopulationBar v-for="b in fanBars" :key="b.key" :title="b.title" :population="b.population" remainder="Not sports fans" :levels="b.levels" :notes="b.notes" />
        <p class="hint">
          Tap a bar for the numbers. Fans come from league fans with no team yet, which every franchise nearby competes for.
          Winning, marketing, media exposure, the stadium and famous players attract them; die-hards build slowly with sustained success
          and stay through the bad years.
        </p>
      </template>

      <template v-else-if="section.id === 'history'">
        <FinanceHistoryChart v-if="history.length" :points="history" />
        <p class="hint">
          {{ fin.history.length ? `${fin.history.length} completed year${fin.history.length === 1 ? '' : 's'}.` : 'No completed years yet. This year is shown as a projection until it closes.' }}
        </p>
      </template>

      <!-- Breakdowns -->
      <BreakdownSection
        v-else-if="section.id === 'revenue'"
        kind="revenue"
        :keys="REVENUE_CATEGORIES"
        :labels="REVENUE_LABELS"
        :lines="proj.revenue"
      />
      <BreakdownSection
        v-else-if="section.id === 'expenses'"
        kind="expenses"
        :keys="EXPENSE_CATEGORIES"
        :labels="EXPENSE_LABELS"
        :lines="proj.expenses"
      />

      <!-- Ticket pricing -->
      <template v-else-if="section.id === 'tickets'">
        <SettingSlider
          label="Ticket pricing philosophy"
          :description="ticketText"
          :model-value="fin.policies.ticketPricing"
          :baseline="league?.ticketPricing"
          low-label="Affordable"
          mid-label="Market"
          high-label="Premium"
          @update:model-value="setPolicy('ticketPricing', $event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li>
            <span>Average ticket</span>
            <span>{{ formatMoney(proj.estimate.tickets.price, { cents: proj.estimate.tickets.price < 10 }) }}
              <small>(market {{ formatMoney(proj.estimate.tickets.marketPrice, { cents: proj.estimate.tickets.marketPrice < 10 }) }})</small></span>
          </li>
          <li>
            <span>Expected crowd</span>
            <span>{{ formatNumber(proj.estimate.tickets.attendance) }} / {{ formatNumber(proj.estimate.tickets.capacity) }}</span>
          </li>
          <li><span>Home games</span><span>{{ proj.estimate.tickets.homeGames }}</span></li>
          <li class="strong"><span>Ticket revenue</span><span>{{ formatMoney(proj.estimate.tickets.revenue) }}</span></li>
        </ul>
        <p class="hint">Prices follow the market and inflation automatically. Pricing well above the market costs popularity over time.</p>
        <button class="btn small reset" @click="game.resetFinancePolicies(['ticketPricing'])">Reset to league norm</button>
      </template>

      <!-- Local media -->
      <template v-else-if="section.id === 'media'">
        <ul v-if="fin.media.opportunities.length" class="opps">
          <li v-for="opp in fin.media.opportunities" :key="opp.id" class="opp">
            <div>
              <strong>{{ opp.headline }}</strong>
              <p class="hint">{{ opp.offers.length }} offer{{ opp.offers.length === 1 ? '' : 's' }}. Unanswered offers lapse when the Start of League Year ends.</p>
            </div>
            <button class="btn small primary" @click="reviewing = opp">Review</button>
          </li>
        </ul>

        <h3 class="sub-head">Active agreements</h3>
        <ul v-if="activeDeals.length" class="details">
          <li v-for="a in activeDeals" :key="a.id">
            <span>{{ a.organization }} <small>· {{ MEDIA_LABELS[a.category] }}</small></span>
            <span>{{ a.annualAmount === 0 ? 'No payment' : a.annualAmount > 0 ? formatMoney(a.annualAmount) : `-${formatMoney(-a.annualAmount)}` }} <small>to {{ agreementEnds(a) }}</small></span>
          </li>
        </ul>
        <p v-else class="hint">None.</p>
        <p v-if="!fin.media.opportunities.length && !activeDeals.length" class="hint">No media organizations have approached the franchise this year.</p>
        <p v-if="leagueExclusive.length" class="hint">
          The league's exclusive {{ leagueExclusive.join(' and ') }} agreement{{ leagueExclusive.length === 1 ? '' : 's' }}
          rule{{ leagueExclusive.length === 1 ? 's' : '' }} out new local deals of that type.
        </p>
      </template>

      <!-- Player compensation -->
      <template v-else-if="section.id === 'players'">
        <SettingSlider
          label="Player compensation philosophy"
          :description="compensationText"
          :model-value="fin.policies.playerCompensation"
          :baseline="league?.playerCompensation"
          low-label="Frugal"
          mid-label="Balanced"
          high-label="Lavish"
          @update:model-value="setPolicy('playerCompensation', $event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li class="strong"><span>Estimated payroll</span><span>{{ formatMoney(proj.estimate.expenses.players) }}</span></li>
          <li><span>Roster</span><span>{{ proj.estimate.rosterSize }} players</span></li>
        </ul>
        <p class="hint">This guides free agency, contract talks and trades; your GM decides contract lengths. They are not a payroll limit; league rules may impose one later.</p>
        <button class="btn small reset" @click="game.resetFinancePolicies(['playerCompensation'])">Reset to league norm</button>
      </template>

      <!-- Stadium & facilities -->
      <template v-else-if="section.id === 'stadium'">
        <ul class="details">
          <li><span>Stadium</span><span>{{ fin.stadium.name }}</span></li>
          <li><span>Capacity</span><span>{{ formatNumber(fin.stadium.capacity) }}</span></li>
          <li>
            <span>Facility quality</span>
            <span class="quality"><span class="qbar"><span class="qfill" :style="{ width: `${fin.stadium.quality}%` }" /></span>{{ fin.stadium.quality }}</span>
          </li>
        </ul>
        <SettingSlider
          label="Stadium & facilities spending"
          :description="facilitiesText"
          :model-value="fin.policies.stadiumFacilities"
          :baseline="league?.stadiumFacilities"
          low-label="Bare minimum"
          mid-label="Standard"
          high-label="Lavish"
          @update:model-value="setPolicy('stadiumFacilities', $event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li><span>Cost multiplier</span><span>×{{ proj.estimate.facilities.multiplier.toFixed(2) }}</span></li>
          <li class="strong"><span>Annual cost</span><span>{{ formatMoney(proj.estimate.facilities.annualCost) }}</span></li>
          <li><span>Long-term effect</span><span>{{ trendLabel(proj.estimate.facilities.qualityTrend) }}</span></li>
        </ul>
        <p class="hint">Spending changes quality gradually, year by year. Capacity only changes through a stadium project.</p>
        <div class="actions">
          <button class="btn small" @click="projectsOpen = true">Stadium projects</button>
          <button class="btn small reset" @click="game.resetFinancePolicies(['stadiumFacilities'])">Reset to league norm</button>
        </div>
      </template>

      <!-- Marketing -->
      <template v-else-if="section.id === 'marketing'">
        <SettingSlider
          label="Marketing spending"
          :description="marketingText"
          :model-value="fin.policies.marketing"
          :baseline="league?.marketing"
          low-label="Minimal"
          mid-label="Standard"
          high-label="Heavy"
          @update:model-value="setPolicy('marketing', $event)"
          @commit="game.save()"
        />
        <ul class="details live">
          <li><span>Standard budget</span><span>{{ formatMoney(proj.estimate.marketing.recommended) }}</span></li>
          <li class="strong"><span>Annual cost</span><span>{{ formatMoney(proj.estimate.marketing.annualCost) }}</span></li>
          <li><span>Reach</span><span>{{ reachLabel(proj.estimate.marketing.strength) }}</span></li>
        </ul>
        <p class="hint">Marketing wins fans gradually, not revenue right away, with diminishing returns. More fans draw bigger crowds. Counted under Other expenses.</p>
        <button class="btn small reset" @click="game.resetFinancePolicies(['marketing'])">Reset to league norm</button>
      </template>

      <!-- Debt & credit -->
      <template v-else-if="section.id === 'credit'">
        <div class="ratings" aria-label="Credit rating scale">
          <span
            v-for="r in CREDIT_RATINGS"
            :key="r"
            class="chip"
            :class="{ now: r === fin.creditRating, next: !fin.closed && r === proj.projectedRating && r !== fin.creditRating, bad: isDistressed(r) }"
          >{{ r }}</span>
        </div>
        <p class="hint">{{ fin.creditRating }}: {{ CREDIT_DESCRIPTIONS[fin.creditRating] }}.</p>
        <ul class="details">
          <li><span>Outstanding debt</span><span :class="{ bad: debt > 0 }">{{ formatMoney(debt) }}</span></li>
          <li><span>Borrowing rate ({{ fin.year }})</span><span>{{ formatPercent(fin.borrowingRate, 1) }}</span></li>
          <template v-if="!fin.closed">
            <li><span>Projected year-end cash</span><span :class="{ bad: proj.projectedCash < 0 }">{{ formatMoney(proj.projectedCash) }}</span></li>
            <li v-if="proj.investmentIncome > 0"><span>Projected investment income</span><span>{{ formatMoney(proj.investmentIncome) }}</span></li>
            <li v-else><span>Projected interest</span><span>{{ formatMoney(proj.interest) }}</span></li>
            <li class="strong"><span>Projected rating</span><span :class="{ bad: isDistressed(proj.projectedRating) }">{{ proj.projectedRating }}</span></li>
          </template>
        </ul>
        <p class="hint">
          Borrowing is automatic and unlimited. Interest is charged only on debt still owed at year end,
          and your rating sets next year's rate. Cash left over at year end earns half that rate.
        </p>
      </template>
    </details>


    <!-- Media offers -->
    <PixelDialog :open="reviewing !== null" :title="reviewing?.headline ?? ''" @close="reviewing = null">
      <template v-if="reviewing">
        <p class="hint">{{ reviewing.blurb }}</p>
        <div v-for="o in reviewing.offers" :key="o.id" class="offer">
          <strong>{{ o.organization }}</strong>
          <span class="amount">{{ offerAmount(o) }}</span>
          <ul class="details">
            <li><span>Duration</span><span>{{ o.duration }} year{{ o.duration === 1 ? '' : 's' }}</span></li>
            <li><span>Audience reach</span><span>{{ cap(o.reach) }}</span></li>
            <li><span>Popularity benefit</span><span>{{ cap(o.popularity) }}</span></li>
          </ul>
          <button class="btn small primary" @click="respond(o.id)">Accept</button>
        </div>
        <p class="hint">An agreement runs its full term. No competing offers come while it is active.</p>
      </template>
      <template #footer>
        <button class="btn" @click="respond(null)">Decline all</button>
        <button class="btn" @click="reviewing = null">Decide later</button>
      </template>
    </PixelDialog>

    <!-- Stadium projects (stub) -->
    <PixelDialog :open="projectsOpen" title="Stadium projects" @close="projectsOpen = false">
      <p v-if="!proposals.length">
        No proposals are available right now. Renovations, new stadiums and relocation offers will appear
        as cities start competing for franchises.
      </p>
      <template #footer>
        <button class="btn primary" @click="projectsOpen = false">Close</button>
      </template>
    </PixelDialog>
  </div>
  </ManagementFrame>
</template>

<style scoped>
.finances { display: grid; gap: 12px; }

.overview { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.tile { display: grid; gap: 2px; align-content: start; }
.tile .label { font-size: 11px; text-transform: uppercase; opacity: 0.75; }
.tile .value { font-size: 20px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.tile .value.good { color: var(--good); }
.tile .value.bad { color: var(--bad); }
.tile .sub { font-size: 11px; opacity: 0.8; }

.warning { box-shadow: 0 0 0 2px var(--bad); }
.warning p { margin: 4px 0 0; font-size: 12px; line-height: 1.4; }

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

.tag {
  margin-left: 8px;
  color: var(--ink);
  font-weight: normal;
  font-size: 12px;
  text-transform: none;
  opacity: 0.8;
}
.hint { margin: 8px 0 0; font-size: 12px; opacity: 0.7; line-height: 1.4; }
.sub-head { margin: 12px 0 6px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.details small { opacity: 0.7; }
.details .strong { font-weight: bold; }
.live { margin: 4px 0 8px; padding: 8px; background: var(--shadow); font-size: 13px; }
.reset { margin-top: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.actions .reset { margin-top: 0; }

.quality { display: flex; align-items: center; gap: 8px; }
.qbar { display: inline-block; width: 80px; height: 8px; background: var(--shadow); box-shadow: 0 0 0 var(--px) var(--ink); }
.qfill { display: block; height: 100%; background: var(--good); }

.opps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.opp { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px; background: var(--shadow); }
.opp .hint { margin-top: 2px; }

.offer { display: grid; gap: 6px; padding: 8px; background: var(--shadow); }
.offer .amount { font-size: 16px; color: var(--accent); }
.offer .btn { justify-self: end; }

.ratings { display: flex; flex-wrap: wrap; gap: 4px; }
.chip { padding: 2px 6px; font-size: 11px; opacity: 0.5; box-shadow: 0 0 0 1px var(--ink); }
.chip.bad { color: var(--bad); }
.chip.now { opacity: 1; background: var(--panel-light); color: var(--accent); }
.chip.next { opacity: 1; box-shadow: 0 0 0 1px var(--ink); outline: 1px dashed var(--ink); outline-offset: 2px; }

.good { color: var(--good); }
.bad { color: var(--bad); }
</style>
