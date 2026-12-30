<script setup lang="ts">
import { computed } from 'vue'
import type { MoneyText } from '@/data/rules/moneyText'
import { committedPayroll, salaryCap, salaryFloor, minimumSalary, maximumSalary } from '@/engine/acquisition/contracts'
import { leagueMoney } from '@/engine/finance/league/preview'
import { useGameStore } from '@/stores/game'
import type { RuleValue } from '@/types/game'
import { formatMoney, formatPercent, formatSignedMoney } from '@/utils/format'

// A Financial Rule explained: how it works, then what it comes to for the owner's own team at the
// setting on screen, so moving it shows what it does (Jeff, Dec 29).

const props = defineProps<{
  ruleId: string
  text: MoneyText
  /** Revenue sharing (%) and the distribution method as set on this screen. */
  sharing: number
  method: string
  current: RuleValue
  /** This rule as set on this screen. */
  shown: RuleValue
}>()

const game = useGameStore()
const s = computed(() => game.game)
const me = computed(() => s.value.userFranchiseId)

const isLeagueMoney = computed(() => props.ruleId === 'REVENUE_SHARING' || props.ruleId === 'DISTRIBUTION_METHOD' || props.ruleId === 'PLAYER_PENSION_CONTRIBUTION')
const money = computed(() => (isLeagueMoney.value ? leagueMoney(s.value, me.value) : null))
const shared = computed(() => money.value?.sharing(props.sharing, props.method) ?? null)
const pension = computed(() => (props.ruleId === 'PLAYER_PENSION_CONTRIBUTION' ? money.value?.pension(Number(props.shown ?? 0), props.method, props.sharing) : null))
const methods = computed(() => new Map((money.value?.methods(props.sharing) ?? []).map((m) => [m.option, m])))

/** What a pay rule in force comes to in dollars. */
const now = computed(() => {
  if (props.current === null) return null
  const g = s.value
  switch (props.ruleId) {
    case 'SALARY_CAP': return `This year's cap is ${formatMoney(salaryCap(g))} a team. You have ${formatMoney(committedPayroll(g, me.value))} committed.`
    case 'SALARY_FLOOR': return `This year's floor is ${formatMoney(salaryFloor(g))} a team. You have ${formatMoney(committedPayroll(g, me.value))} committed.`
    case 'MINIMUM_SALARY': return `This year's minimum is ${formatMoney(minimumSalary(g))}.`
    case 'MAXIMUM_PLAYER_SALARY': return `This year's maximum is ${formatMoney(maximumSalary(g))}.`
    default: return null
  }
})
</script>

<template>
  <div class="money">
    <p v-for="(p, i) in text.about" :key="i">{{ p }}</p>

    <div v-if="ruleId === 'REVENUE_SHARING' && shared" class="yours">
      <strong>Your team at {{ sharing }}%, split {{ method === 'Equal' ? 'equally' : `by ${method}` }}</strong>
      <ul v-if="sharing > 0">
        <li><span>You pay in</span><span>{{ formatMoney(shared.pays) }}</span></li>
        <li><span>You get back</span><span>{{ formatMoney(shared.back) }}</span></li>
        <li class="net"><span>Difference</span><span :class="shared.back < shared.pays ? 'bad' : 'good'">{{ formatSignedMoney(Math.round(shared.back - shared.pays)) }}</span></li>
      </ul>
      <p v-else>Nobody pays in, so nothing is shared.</p>
      <p class="small">Estimated from this year's revenue. Move the percentage to compare.</p>
    </div>

    <template v-if="text.options">
      <dl>
        <template v-for="(why, option) in text.options" :key="option">
          <dt>
            <span>{{ option }}</span>
            <span v-if="methods.get(String(option))" :class="{ bad: methods.get(String(option))!.amount < 0 }">
              {{ formatMoney(methods.get(String(option))!.amount) }} <small>({{ formatPercent(methods.get(String(option))!.share, 1) }})</small>
            </span>
          </dt>
          <dd>{{ why }}</dd>
        </template>
      </dl>
      <p class="small">The amounts are what your team would get this year, before what it pays into revenue sharing ({{ sharing }}%).</p>
    </template>

    <p v-if="pension && pension.total > 0">At {{ shown }}%, pensions cost the league about {{ formatMoney(pension.total) }} a year. Your team's part of that is {{ formatMoney(pension.mine) }}.</p>
    <p v-if="now">{{ now }}</p>
  </div>
</template>

<style scoped>
.money { display: grid; gap: 6px; line-height: 1.4; }
.money p { margin: 0; }
.yours { padding: 8px; border: 1px solid var(--panel-light); }
.yours ul { list-style: none; margin: 4px 0; padding: 0; }
.yours li, dt { display: flex; justify-content: space-between; gap: 8px; font-variant-numeric: tabular-nums; }
.net { border-top: 1px solid var(--panel-light); font-weight: bold; }
.small { font-size: 11px; opacity: 0.75; }
dl { margin: 0; }
dt { margin-top: 6px; font-weight: bold; }
dt small { font-weight: normal; opacity: 0.75; }
dd { margin: 0; opacity: 0.9; }
.good { color: var(--good); }
.bad { color: var(--bad); }
</style>
