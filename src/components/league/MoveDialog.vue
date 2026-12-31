<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { TEAM_NAME_LENGTH } from '@/data/teamNames'
import { cleanAbbreviation, isValidAbbreviation, teamNickname, uniqueAbbreviation } from '@/engine/league/teamNames'
import { canRealign, fansAfterMove, fansAround, moveVenues, type MovePlan } from '@/engine/relocation/move'
import type { MoveCase } from '@/engine/relocation/review'
import { estimateFacilities } from '@/engine/finance/estimators'
import { financing, levelPayment, stadiumLoanRate } from '@/engine/stadium/loans'
import { STADIUM_LOAN } from '@/data/finance'
import { franchiseFanCounts } from '@/engine/world/fans'
import type { Franchise } from '@/types/game'
import { compactNumber, formatMoney, formatNumber, formatPercent } from '@/utils/format'

// The move itself (Jeff, Dec 31): where the club will play, what it will be called, the whole bill,
// and what it does to the fans, before there is no way back. Long, so it scrolls between its title
// and its buttons.

const props = defineProps<{ team: Franchise; move: MoveCase }>()
const emit = defineEmits<{ close: []; moved: [] }>()
const game = useGameStore()
const g = computed(() => game.game)
const to = computed(() => getCity(props.move.there.cityId))
const from = computed(() => getCity(props.team.cityId))
const fin = computed(() => g.value.finances[props.team.id]!)
const quote = computed(() => props.move.quote)

const name = ref(to.value.name)
const mascot = ref(props.team.mascot)
const others = computed(() => g.value.franchises.filter((f) => f.id !== props.team.id).map((f) => f.abbreviation))
const abbreviation = ref(uniqueAbbreviation(to.value, props.team.mascot, others.value))
const codeTaken = computed(() => others.value.includes(abbreviation.value))
const named = computed(() => name.value.trim().length > 0 && mascot.value.trim().length > 0 && isValidAbbreviation(abbreviation.value) && !codeTaken.value)

const venues = moveVenues(g.value, { name: to.value.name, mascot: props.team.mascot }, props.move.there.cityId, props.move.there.crowd)
const venueId = ref(venues[0]!.id)
const venue = computed(() => venues.find((v) => v.id === venueId.value)!)
/** Rent and upkeep a year, at the club's spending. */
const yearly = (v: (typeof venues)[number]) => estimateFacilities(g.value, { ...fin.value, stadium: v.stadium }, fin.value.policies.stadiumFacilities).annualCost
const realign = ref(true)
const divisions = computed(() => canRealign(g.value))

const bill = computed(() => {
  const q = quote.value
  const cash = fin.value.cash - q.net
  const { cash: spent, loan } = financing({ cash }, venue.value.cost)
  const rate = stadiumLoanRate(g.value, fin.value)
  return { cash: cash - spent, loan, rate, payment: loan ? levelPayment(loan, rate, STADIUM_LOAN.years) : 0 }
})
const moved = computed(() => ({ cityId: props.move.there.cityId, fans: fansAfterMove(g.value.world, props.team, props.move.there.cityId, props.move.there.place) }))
const fans = computed(() => {
  const w = g.value.world
  return [props.team, moved.value].map((t) => {
    const { total } = franchiseFanCounts(w, t)
    const [old, fresh] = [fansAround(w, t, props.team.cityId), fansAround(w, t, props.move.there.cityId)]
    const everyone = total.casual + total.dieHard
    return { old, fresh, rest: Math.max(0, everyone - old - fresh), dieHard: total.dieHard }
  })
})

const sure = ref(false)
async function go() {
  const plan: MovePlan = { teamId: props.team.id, cityId: props.move.there.cityId, quote: quote.value, venue: venue.value, name: name.value, mascot: mascot.value, abbreviation: abbreviation.value, realign: divisions.value && realign.value }
  await game.relocateTeam(plan)
  emit('moved')
}
</script>

<template>
  <Teleport to="body">
    <div class="overlay" @click.self="emit('close')">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="`Move to ${to.name}`">
        <header><h2>{{ from.name }} to {{ to.name }}</h2></header>
        <div class="body">
          <h3>Where they'll play</h3>
          <label v-for="v in venues" :key="v.id" class="venue" :class="{ on: v.id === venueId }">
            <input v-model="venueId" type="radio" :value="v.id" />
            <span><strong>{{ v.label }}</strong><small>{{ formatNumber(v.stadium.capacity) }} seats · {{ formatMoney(yearly(v)) }} a year{{ v.cost ? '' : ' with rent' }}</small></span>
            <span v-if="v.cost" class="amt">{{ formatMoney(v.cost) }}</span>
          </label>
          <p class="hint">Expect crowds of about {{ compactNumber(move.there.newCrowd) }} at first, and about {{ compactNumber(move.there.crowd) }} once the town takes to them, which is likely to need ten years or more.</p>

          <h3>What they'll be called</h3>
          <div class="names">
            <label>Location name<input v-model="name" class="text-input" type="text" :maxlength="TEAM_NAME_LENGTH" /></label>
            <label>Mascot<input v-model="mascot" class="text-input" type="text" :maxlength="TEAM_NAME_LENGTH" /></label>
            <label>Abbrev.<input :value="abbreviation" class="text-input" type="text" maxlength="3" autocapitalize="characters" @input="abbreviation = cleanAbbreviation(($event.target as HTMLInputElement).value)" /></label>
          </div>
          <p v-if="codeTaken" class="hint bad">Another club already uses {{ abbreviation }}.</p>
          <label v-if="divisions" class="check"><input v-model="realign" type="checkbox" /> Redraw the divisions to cut down on travel</label>

          <h3>The bill</h3>
          <ul class="details">
            <li v-if="quote.lease"><span>Getting out of the lease</span><span>{{ formatMoney(quote.lease) }}</span></li>
            <li><span>Uprooting the organization</span><span>{{ formatMoney(quote.uproot) }}</span></li>
            <li><span>Moving everyone and everything</span><span>{{ formatMoney(quote.hauling) }}</span></li>
            <li v-if="quote.repay"><span>Paid back to {{ from.name }} for leaving early</span><span>{{ formatMoney(quote.repay) }}</span></li>
            <li v-if="quote.salvage"><span>Selling the old stadium</span><span class="good">−{{ formatMoney(quote.salvage) }}</span></li>
            <li><span>Help from {{ to.name }}</span><span class="good">−{{ formatMoney(quote.assistance) }}</span></li>
            <li class="strong"><span>{{ quote.net >= 0 ? 'To pay' : 'Left over' }}</span><span>{{ formatMoney(Math.abs(quote.net)) }}</span></li>
            <li v-if="venue.cost"><span>New stadium</span><span>{{ formatMoney(venue.cost) }}</span></li>
            <li v-if="bill.loan"><span>Stadium loan, {{ formatPercent(bill.rate, 1) }} for {{ STADIUM_LOAN.years }} years</span><span>{{ formatMoney(bill.payment) }}/year</span></li>
            <li><span>Cash afterwards</span><span :class="{ bad: bill.cash < 0 }">{{ formatMoney(bill.cash) }}</span></li>
          </ul>
          <p v-if="fin.stadiumLoans?.length" class="hint">What is still owed on the old stadium stays with the club.</p>
          <p class="hint">The city wants the club for {{ quote.stay }} years. Leave sooner and part of its help has to be paid back.</p>

          <h3>The fans</h3>
          <table class="fans">
            <thead><tr><th /><th>Now</th><th>After</th></tr></thead>
            <tbody>
              <tr><th>Around {{ from.name }}</th><td>{{ compactNumber(fans[0]!.old) }}</td><td class="bad">{{ compactNumber(fans[1]!.old) }}</td></tr>
              <tr><th>Around {{ to.name }}</th><td>{{ compactNumber(fans[0]!.fresh) }}</td><td>{{ compactNumber(fans[1]!.fresh) }}</td></tr>
              <tr><th>Everywhere else</th><td>{{ compactNumber(fans[0]!.rest) }}</td><td>{{ compactNumber(fans[1]!.rest) }}</td></tr>
              <tr><th>Die-hards among them</th><td>{{ compactNumber(fans[0]!.dieHard) }}</td><td>{{ compactNumber(fans[1]!.dieHard) }}</td></tr>
            </tbody>
          </table>
          <p class="hint">Local radio and television deals end. {{ from.name }} won't forgive this.</p>
        </div>
        <footer>
          <template v-if="!sure">
            <button class="btn" @click="emit('close')">Stay in {{ from.name }}</button>
            <button class="btn" :disabled="!named" @click="sure = true">Move the {{ teamNickname(team) }}</button>
          </template>
          <template v-else>
            <p>Move for good? This can't be undone.</p>
            <button class="btn" @click="sure = false">No</button>
            <button class="btn" :disabled="game.busy" @click="go">Yes, Move</button>
          </template>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; z-index: 10; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 8px; }
.sheet { background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); width: min(520px, 100%); max-height: min(94vh, 100%); display: flex; flex-direction: column; min-height: 0; }
header, footer { flex: none; padding: 10px 12px; }
header { border-bottom: 2px solid var(--panel-light); }
header h2 { margin: 0; font-size: 15px; }
footer { border-top: 2px solid var(--panel-light); display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
footer p { margin: 0; flex: 1 1 100%; font-size: 13px; }
.body { overflow-y: auto; padding: 4px 12px 12px; min-height: 0; }
h3 { margin: 14px 0 6px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.venue { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 7px 6px; border: 1px solid var(--panel-light); margin-bottom: 4px; font-size: 13px; cursor: pointer; }
.venue.on { border-color: var(--accent); }
small { display: block; font-size: 11px; opacity: 0.8; }
.names { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) 74px; gap: 8px; }
.names label { display: grid; gap: 4px; font-size: 11px; }
.names input { width: 100%; min-width: 0; }
.check { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; }
.hint { margin: 6px 0 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.good { color: var(--good); }
.bad { color: var(--bad); opacity: 1; }
.fans { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.fans th { text-align: left; font-weight: normal; padding: 4px 0; }
.fans thead th { text-align: right; font-size: 11px; text-transform: uppercase; opacity: 0.7; }
.fans td { text-align: right; }
.fans tbody tr { border-top: 1px solid var(--panel-light); }
</style>
