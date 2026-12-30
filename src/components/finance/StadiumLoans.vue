<script setup lang="ts">
import { computed, ref } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { STADIUM_LOAN } from '@/data/finance'
import { canPayDown, levelPayment, refinanceable, stadiumDebt, stadiumLoanRate, stadiumPayment } from '@/engine/stadium/loans'
import { useGameStore } from '@/stores/game'
import { formatMoney, formatPercent } from '@/utils/format'

// Stadium loans (Jeff, Dec 30): what is owed on the stadium, paying ahead, and moving stadium
// spending that ended up as ordinary debt onto a loan. On Franchise Finances and the stadium screen.

const game = useGameStore()
const fin = computed(() => game.userFinances!)
const loans = computed(() => fin.value.stadiumLoans ?? [])
const owed = computed(() => stadiumDebt(fin.value))
const payment = computed(() => stadiumPayment(fin.value))
const movable = computed(() => refinanceable(game.game, fin.value))
const rate = computed(() => stadiumLoanRate(game.game, fin.value))
const spare = computed(() => canPayDown(fin.value))

const moving = ref(false)
async function move() {
  await game.refinanceStadiumDebt()
  moving.value = false
}
const paying = ref(false)
const share = ref(0.5)
const amount = computed(() => Math.round(spare.value * share.value))
async function pay() {
  await game.payDownStadiumLoan(amount.value)
  paying.value = false
}
</script>

<template>
  <div v-if="loans.length || movable > 0" class="loans">
    <template v-if="loans.length">
      <h3>Stadium loans</h3>
      <ul class="details">
        <li class="strong"><span>Still owed</span><span>{{ formatMoney(owed) }}</span></li>
        <li><span>Payment each year end</span><span>{{ formatMoney(payment) }}</span></li>
        <li v-for="l in loans" :key="l.id"><span>From {{ l.year }}, paid off in {{ l.endYear }}</span><span>{{ formatMoney(l.balance) }} at {{ formatPercent(l.rate, 1) }}</span></li>
      </ul>
      <p class="hint">The rate never changes, and stadium loans count for little against your credit rating.</p>
      <button v-if="spare > 0" class="btn small" @click="paying = true">Pay Ahead</button>
    </template>
    <div v-if="movable > 0" class="offer">
      <p><strong>{{ formatMoney(movable) }} of your debt went into your stadium.</strong> You can move it to a stadium loan at {{ formatPercent(rate, 1) }} instead of {{ formatPercent(fin.borrowingRate, 1) }}.</p>
      <button class="btn small primary" @click="moving = true">Refinance</button>
    </div>

    <PixelDialog :open="moving" title="Refinance the Stadium" @close="moving = false">
      <ul class="details">
        <li><span>Moved to a stadium loan</span><span>{{ formatMoney(movable) }}</span></li>
        <li><span>Rate, fixed for {{ STADIUM_LOAN.years }} years</span><span>{{ formatPercent(rate, 1) }}</span></li>
        <li class="strong"><span>Payment each year end</span><span>{{ formatMoney(levelPayment(movable, rate, STADIUM_LOAN.years)) }}</span></li>
        <li><span>Interest on it now, a year</span><span>{{ formatMoney(movable * fin.borrowingRate) }}</span></li>
      </ul>
      <p class="hint">Part of each payment pays back the loan. Any other debt stays as it is.</p>
      <template #footer>
        <button class="btn primary" :disabled="game.busy || movable <= 0" @click="move">Refinance</button>
        <button class="btn" @click="moving = false">Not now</button>
      </template>
    </PixelDialog>

    <PixelDialog :open="paying" title="Pay Ahead" @close="paying = false">
      <div class="shares">
        <button v-for="x in [0.25, 0.5, 0.75, 1]" :key="x" class="btn small" :class="{ primary: share === x }" :aria-pressed="share === x" @click="share = x">{{ formatMoney(spare * x) }}</button>
      </div>
      <p class="hint">The loan still ends the same year, so every payment from now on gets smaller. Keep enough cash for the year: running short is ordinary debt, at {{ formatPercent(fin.borrowingRate, 1) }}.</p>
      <template #footer>
        <button class="btn primary" :disabled="game.busy || amount <= 0" @click="pay">Pay {{ formatMoney(amount) }}</button>
        <button class="btn" @click="paying = false">Cancel</button>
      </template>
    </PixelDialog>
  </div>
</template>

<style scoped>
.loans { display: grid; gap: 6px; }
h3 { margin: 10px 0 0; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.hint { margin: 2px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.loans > .btn { justify-self: start; }
.strong { font-weight: bold; }
.offer { display: grid; gap: 8px; justify-items: start; padding: 8px 10px; border-left: 3px solid var(--accent); font-size: 13px; line-height: 1.4; }
.offer p { margin: 0; }
.shares { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
</style>
