<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { useGameStore } from '@/stores/game'
import { estimateFacilities, estimateTickets } from '@/engine/finance/estimators'
import { bookOf } from '@/engine/stadium/value'
import { RENOVATIONS, EXPANSION, STADIUM_VALUE } from '@/data/stadium'
import { STADIUM_LOAN } from '@/data/finance'
import { financing, levelPayment, stadiumLoanRate } from '@/engine/stadium/loans'
import StadiumLoans from '@/components/finance/StadiumLoans.vue'
import {
  availableTech, namingOffer, newVenueOptions, OUTSIDE_WINDOW, projectBlocked, quoteProject,
  type RenovationLevel, type StadiumProject, type TechChange,
} from '@/engine/stadium/stadium'
import type { Stadium } from '@/types/finance'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'

// Stadium & Facilities (Detail - Stadium and Facilities §8): one permanent screen. What the venue
// is, how full it gets and what it costs; renovation, expansion and a new venue at the Start of
// League Year, each previewed before it is accepted. Ticket pricing and the spending slider stay
// on Franchise Finances.

const game = useGameStore()
const router = useRouter()

const s = computed(() => game.state!)
const teamId = computed(() => s.value.userFranchiseId)
const team = computed(() => s.value.franchises.find((f) => f.id === teamId.value)!)
const fin = computed(() => s.value.finances[teamId.value]!)
const st = computed(() => fin.value.stadium)
const tickets = computed(() => estimateTickets(s.value, teamId.value, fin.value, fin.value.policies.ticketPricing))
const facilities = computed(() => estimateFacilities(s.value, fin.value, fin.value.policies.stadiumFacilities))
const book = computed(() => bookOf(s.value, st.value, s.value.clock.leagueYear))
const tech = computed(() => availableTech(s.value))
const open = computed(() => s.value.clock.phase === 'StartOfLeagueYear')

const ROOF = { outdoor: 'Open air', enclosed: 'Dome', retractable: 'Retractable roof' } as const
const SURFACE = { grass: 'Natural grass', turf: 'Artificial turf' } as const
const utilization = computed(() => (st.value.capacity ? tickets.value.attendance / st.value.capacity : 0))
const crowded = computed(() => tickets.value.demand > st.value.capacity)

// ---- Projects ----

type Kind = 'renovate' | 'expand' | 'replace'
const choosing = ref<Kind | null>(null)
const level = ref<RenovationLevel>('minor')
const change = ref<TechChange>({})
const step = ref<number>(EXPANSION.steps[1]!)
const newTech = ref<{ enclosed: boolean; retractable: boolean; turf: boolean }>({ enclosed: false, retractable: false, turf: false })
const optionIndex = ref(0)

const options = computed(() => newVenueOptions(s.value, team.value, tickets.value.demand, newTech.value))
const project = computed<StadiumProject | null>(() => {
  if (choosing.value === 'renovate') return { kind: 'renovate', level: level.value, change: change.value }
  if (choosing.value === 'expand') return { kind: 'expand', step: step.value }
  if (choosing.value === 'replace') {
    const option = options.value[optionIndex.value]
    return option ? { kind: 'replace', option } : null
  }
  return null
})
const blocked = (p: StadiumProject) => projectBlocked(s.value, teamId.value, p)
const reasonFor = (kind: Kind) => {
  if (!open.value) return OUTSIDE_WINDOW
  if (kind !== 'replace' && st.value.ownership === 'rented') return 'You rent this venue: only the owner can renovate or expand it.'
  return blocked(kind === 'renovate' ? { kind, level: 'minor' } : kind === 'expand' ? { kind, step: EXPANSION.steps[0]! } : { kind: 'replace', option: options.value[0]! })
}

/** Before committing (§8): cost, the venue after, running costs, crowds and money. */
const preview = computed(() => {
  const p = project.value
  if (!p) return null
  const why = blocked(p)
  const q = quoteProject(s.value, teamId.value, p)
  const after = { ...fin.value, stadium: q.stadium }
  const cost = estimateFacilities(s.value, after, fin.value.policies.stadiumFacilities).annualCost
  const crowd = estimateTickets(s.value, teamId.value, after, fin.value.policies.ticketPricing)
  return { why, quote: q, upkeep: cost, crowd, ...borrowing(q.cost) }
})
/** What comes out of cash, and the loan for the rest. */
function borrowing(cost: number) {
  const { cash, loan } = financing(fin.value, cost)
  const rate = stadiumLoanRate(s.value, fin.value)
  return { cashAfter: fin.value.cash - cash, loan, rate, payment: loan ? levelPayment(loan, rate, STADIUM_LOAN.years) : 0 }
}
function start(kind: Kind) {
  choosing.value = kind
  level.value = 'minor'
  change.value = {}
  step.value = EXPANSION.steps[1]!
  optionIndex.value = 0
}
async function accept() {
  const p = project.value
  if (!p || blocked(p)) return
  await game.stadiumProject(p)
  choosing.value = null
}

const offer = computed(() => namingOffer(s.value, teamId.value))
const naming = ref(false)
async function sellNaming() {
  await game.sellStadiumNaming()
  naming.value = false
}

const techList = (v: Stadium) => [ROOF[v.roof], SURFACE[v.surface], v.lights ? 'Lights' : 'No lights'].join(' · ')
const yearsLeft = (n: number) => (n <= 0 ? 'None' : n < 1.5 ? '1 year' : `${Math.round(n)} years`)
const pct = (v: number) => `${Math.round(v * 100)}%`
</script>

<template>
  <ManagementFrame screen="stadium">
    <div class="stadium columns">
      <section class="panel">
        <h2>{{ st.name }}</h2>
        <p class="sub">{{ st.ownership === 'owned' ? 'Owned' : 'Rented' }} · built {{ st.yearBuilt }} · {{ techList(st) }}</p>
        <p v-if="st.naming" class="sub">Naming rights: {{ st.naming.company }}, {{ formatMoney(st.naming.annualAmount) }} a year through {{ st.naming.endYear }}</p>
        <ul class="details">
          <li><span>Capacity</span><span>{{ formatNumber(st.capacity) }}</span></li>
          <li>
            <span>Condition</span>
            <span class="meter"><span class="bar"><span class="fill" :style="{ width: `${st.condition}%` }" /></span>{{ st.condition }}</span>
          </li>
          <li>
            <span>Facilities quality</span>
            <span class="meter"><span class="bar"><span class="fill q" :style="{ width: `${st.quality}%` }" /></span>{{ st.quality }}</span>
          </li>
          <template v-if="st.ownership === 'owned'">
            <li><span>Stadium value</span><span>{{ formatMoney(book.value) }}</span></li>
            <li><span>Expected life left</span><span>{{ yearsLeft(book.left) }}</span></li>
          </template>
        </ul>
        <p v-if="st.ownership === 'owned'" class="hint">
          The stadium counts toward your franchise's value. It opens at {{ pct(STADIUM_VALUE.dayOne) }} of what it cost and loses a little every year
          until its expected life runs out. Renovations, and spending above standard, make it last longer.
        </p>
        <p class="hint">
          Condition follows your Stadium &amp; Facilities spending. Quality falls behind as standards move on, and improves only in a well-kept
          venue with spending above standard{{ st.ownership === 'rented' ? '; as a tenant you can only do so much' : '' }}.
        </p>
      </section>

      <section class="panel">
        <h2>Crowds</h2>
        <ul class="details">
          <li><span>Average crowd</span><span>{{ formatNumber(tickets.attendance) }} ({{ pct(utilization) }} full)</span></li>
          <li><span>Would come if there were room</span><span>{{ formatNumber(tickets.demand) }}</span></li>
        </ul>
        <p class="hint">
          {{ crowded ? 'More people want in than you can seat: a bigger venue would sell more tickets.' : 'There are empty seats: the limit is how many want to come, not the venue.' }}
          These are estimates, not guarantees.
        </p>
      </section>

      <section class="panel">
        <h2>Costs</h2>
        <ul class="details">
          <li v-if="st.ownership === 'rented'"><span>Rent</span><span>{{ formatMoney(st.annualRent) }} a year</span></li>
          <li class="strong"><span>Stadium &amp; facilities, this year</span><span>{{ formatMoney(facilities.annualCost) }}</span></li>
        </ul>
        <StadiumLoans />
        <button class="btn small" @click="router.push({ name: 'franchise-finances' })">Spending &amp; ticket prices</button>
      </section>

      <section class="panel">
        <h2>Projects</h2>
        <div class="actions">
          <div class="action">
            <button class="btn" :disabled="!!reasonFor('renovate')" @click="start('renovate')">Renovate Stadium</button>
            <p v-if="reasonFor('renovate')" class="hint">{{ reasonFor('renovate') }}</p>
          </div>
          <div class="action">
            <button class="btn" :disabled="!!reasonFor('expand')" @click="start('expand')">Expand Stadium</button>
            <p v-if="reasonFor('expand')" class="hint">{{ reasonFor('expand') }}</p>
          </div>
          <div class="action">
            <button class="btn" :disabled="!open" @click="start('replace')">Find or Build New Stadium</button>
            <p v-if="!open" class="hint">{{ OUTSIDE_WINDOW }}</p>
          </div>
          <div v-if="offer" class="action">
            <button class="btn" @click="naming = true">Sell Naming Rights</button>
          </div>
        </div>
        <p class="hint">Projects take effect at once and are paid for now, from your cash first. A stadium loan at a fixed rate covers the rest.</p>
      </section>
    </div>

    <PixelDialog :open="choosing !== null" :title="choosing === 'renovate' ? 'Renovate Stadium' : choosing === 'expand' ? 'Expand Stadium' : 'Find or Build New Stadium'" @close="choosing = null">
      <div class="choose">
        <template v-if="choosing === 'renovate'">
          <label v-for="(r, id) in RENOVATIONS" :key="id" class="radio"><input v-model="level" type="radio" :value="id" /> {{ r.label }}</label>
          <h3>Technology</h3>
          <label v-if="tech.lights && !st.lights" class="radio"><input :checked="!!change.lights" type="checkbox" @change="change = { ...change, lights: ($event.target as HTMLInputElement).checked }" /> Add lights</label>
          <label v-if="tech.turf" class="radio">
            <input :checked="(change.surface ?? st.surface) === 'turf'" type="checkbox" @change="change = { ...change, surface: ($event.target as HTMLInputElement).checked ? 'turf' : 'grass' }" /> Artificial turf
          </label>
          <label v-if="tech.enclosed && st.roof === 'outdoor'" class="radio"><input :checked="change.roof === 'enclosed'" type="checkbox" @change="change = { ...change, roof: ($event.target as HTMLInputElement).checked ? 'enclosed' : undefined }" /> Add a dome</label>
          <label v-if="tech.retractable && st.roof !== 'retractable'" class="radio"><input :checked="change.roof === 'retractable'" type="checkbox" @change="change = { ...change, roof: ($event.target as HTMLInputElement).checked ? 'retractable' : undefined }" /> Add a retractable roof</label>
          <p v-if="!tech.lights && !tech.turf && !tech.enclosed" class="hint">No new stadium technology has been invented yet.</p>
        </template>
        <template v-else-if="choosing === 'expand'">
          <label v-for="x in EXPANSION.steps" :key="x" class="radio"><input v-model="step" type="radio" :value="x" /> +{{ Math.round(x * 100) }}% seats</label>
        </template>
        <template v-else-if="choosing === 'replace'">
          <label v-for="(o, i) in options" :key="o.id" class="radio">
            <input v-model="optionIndex" type="radio" :value="i" /> {{ o.label }} <span class="hint">{{ o.cost ? formatMoney(o.cost) : `rent ${formatMoney(o.stadium.annualRent)} a year` }}</span>
          </label>
          <template v-if="tech.enclosed || tech.turf">
            <h3>For a new build</h3>
            <label v-if="tech.enclosed" class="radio"><input v-model="newTech.enclosed" type="checkbox" /> Dome</label>
            <label v-if="tech.retractable" class="radio"><input v-model="newTech.retractable" type="checkbox" /> Retractable roof</label>
            <label v-if="tech.turf" class="radio"><input v-model="newTech.turf" type="checkbox" /> Artificial turf</label>
          </template>
        </template>

        <div v-if="preview" class="preview">
          <h3>After</h3>
          <ul class="details">
            <li class="strong"><span>Cost now</span><span>{{ formatMoney(preview.quote.cost) }}</span></li>
            <li><span>Capacity</span><span>{{ formatNumber(preview.quote.stadium.capacity) }}</span></li>
            <li><span>Condition / quality</span><span>{{ preview.quote.stadium.condition }} / {{ preview.quote.stadium.quality }}</span></li>
            <template v-if="preview.quote.stadium.book">
              <li><span>Stadium value</span><span>{{ formatMoney(preview.quote.stadium.book.value) }}</span></li>
              <li><span>Expected life left</span><span>{{ yearsLeft(preview.quote.stadium.book.left) }}</span></li>
            </template>
            <li><span>Venue</span><span>{{ techList(preview.quote.stadium) }}</span></li>
            <li><span>Stadium &amp; facilities a year</span><span>{{ formatMoney(preview.upkeep) }}</span></li>
            <li><span>Average crowd</span><span>{{ formatNumber(preview.crowd.attendance) }}</span></li>
            <li><span>Cash afterwards</span><span :class="{ bad: preview.cashAfter < 0 }">{{ formatMoney(preview.cashAfter) }}</span></li>
          </ul>
          <template v-if="preview.loan">
            <h3>Stadium loan</h3>
            <ul class="details">
              <li><span>Borrowed</span><span>{{ formatMoney(preview.loan) }}</span></li>
              <li><span>Rate, fixed for {{ STADIUM_LOAN.years }} years</span><span>{{ formatPercent(preview.rate, 1) }}</span></li>
              <li class="strong"><span>Payment each year end</span><span>{{ formatMoney(preview.payment) }}</span></li>
            </ul>
            <p class="hint">Make sure the bigger crowds can carry the payment. If you run short of cash, that is ordinary debt, and it does hurt your credit rating.</p>
          </template>
          <p v-if="preview.why" class="hint bad">{{ preview.why }}</p>
        </div>
      </div>
      <template #footer>
        <button class="btn" :disabled="!preview || !!preview.why || game.busy" @click="accept">Accept</button>
        <button class="btn" @click="choosing = null">Cancel</button>
      </template>
    </PixelDialog>

    <PixelDialog :open="naming && !!offer" title="Sell Naming Rights" @close="naming = false">
      <p v-if="offer">
        {{ offer.company }} will pay {{ formatMoney(offer.annualAmount) }} a year for {{ offer.years }} years to put its name on your stadium.
      </p>
      <template #footer>
        <button class="btn" :disabled="game.busy" @click="sellNaming">Accept</button>
        <button class="btn" @click="naming = false">Not now</button>
      </template>
    </PixelDialog>
  </ManagementFrame>
</template>

<style scoped>
.stadium { display: grid; gap: 12px; }
h2 { margin: 0 0 4px; font-size: 16px; }
h3 { margin: 10px 0 4px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.sub { margin: 0 0 6px; font-size: 12px; opacity: 0.85; }
.hint { margin: 6px 0 0; font-size: 12px; opacity: 0.75; line-height: 1.4; }
.hint.bad, .bad { color: var(--bad); opacity: 1; }
.meter { display: inline-flex; align-items: center; gap: 6px; }
.bar { width: 90px; height: 8px; background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(244, 244, 244, 0.25); display: inline-block; }
.fill { display: block; height: 100%; background: var(--good); }
.fill.q { background: var(--chart-2); }
.actions { display: grid; gap: 8px; }
.action { display: grid; gap: 2px; }
.choose { display: grid; gap: 4px; }
.radio { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.preview { margin-top: 6px; border-top: 1px solid var(--panel-light); padding-top: 4px; }
</style>
