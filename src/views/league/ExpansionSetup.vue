<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import HoldButton from '@/components/ui/HoldButton.vue'
import RadioGroup from '@/components/ui/RadioGroup.vue'
import ToggleRow from '@/components/ui/ToggleRow.vue'
import { useExpansionPlan } from '@/stores/expansionPlan'
import { useGameStore } from '@/stores/game'
import { draftSize, draftUseful, expansionBlocked, mostClubs, pullBack, rosterSize, starterCount, usualProtection } from '@/engine/expansion/plan'
import { optionRule } from '@/engine/rules/rules'
import type { RookiePlace } from '@/types/acquisition'
import { formatPercent } from '@/utils/format'

// Before any city is picked (Jeff, Dec 31): how many clubs join, and how they fill their rosters.

const router = useRouter()
const route = useRoute()
const g = computed(() => useGameStore().game)
const plan = useExpansionPlan()
plan.open()

const blocked = computed(() => expansionBlocked(g.value))
const most = computed(() => mostClubs(g.value))
const counts = computed(() => Array.from({ length: most.value }, (_, i) => i + 1))
const after = computed(() => g.value.franchises.length + plan.clubs)

const usual = computed(() => usualProtection(g.value, plan.clubs))
const starters = computed(() => starterCount(g.value))
const size = computed(() => draftSize(g.value, plan.clubs, plan.roster.protect))
/** Nobody to choose from however few are protected: contracts run out every year. */
const pointless = computed(() => !draftUseful(g.value, Math.max(1, Math.round(starters.value / 4))))
const change = (by: number) => (plan.roster.protect = Math.min(rosterSize(g.value) - 1, Math.max(1, plan.roster.protect + by)))

const hasDraft = computed(() => optionRule(g.value, 'DRAFT_FORMAT', 'None') !== 'None')
const n = computed(() => plan.clubs)
const PLACES = computed<{ value: RookiePlace; label: string; hint: string }[]>(() => [
  { value: 'first', label: 'First in every round', hint: n.value === 1 ? 'The new club gets the #1 pick.' : `The new clubs get the first ${n.value} picks, taking turns to go first.` },
  { value: 'middle', label: 'Middle of every round', hint: 'Like an average team.' },
  { value: 'last', label: 'End of every round', hint: 'After everyone else, like a champion.' },
])
</script>

<template>
  <MainScreen title="Expansion" subtitle="Setup" columns>
    <div class="across top"><button class="btn small" @click="router.push({ name: 'league-expansion' })">Back</button></div>
    <section v-if="blocked" class="panel across"><p class="note">{{ blocked }}</p></section>
    <template v-else>
      <section class="panel">
        <h2>How Many New Clubs?</h2>
        <div class="counts" role="radiogroup" aria-label="New clubs">
          <button v-for="c in counts" :key="c" class="count" role="radio" :aria-checked="c === plan.clubs" :class="{ on: c === plan.clubs }" @click="plan.setClubs(c)">{{ c }}</button>
        </div>
        <p class="note">The league goes from {{ g.franchises.length }} clubs to {{ after }}{{ after % 2 ? ', so one club sits out each week' : '' }}. Each new owner pays the league a fee, which is shared out with the rest of the league's money. From then on that money is split {{ after }} ways.</p>
      </section>

      <section class="panel">
        <h2>Expansion Draft</h2>
        <p v-if="pointless" class="note">Nearly every contract runs out this year, so almost every player is on the market anyway. The new clubs will build their teams in Free Agency.</p>
        <template v-else>
          <ToggleRow v-model="plan.roster.draft" label="Hold an Expansion Draft" hint="New clubs choose from the players the other clubs don't protect, before Free Agency." />
          <template v-if="plan.roster.draft">
            <div class="stepper">
              <span>Each club protects<small>{{ formatPercent(plan.roster.protect / starters) }} of its {{ starters }} starters{{ plan.roster.protect === usual ? ' (usual)' : '' }}</small></span>
              <HoldButton class="btn small" aria-label="Fewer" :step="() => change(-1)">−</HoldButton>
              <strong>{{ plan.roster.protect }}</strong>
              <HoldButton class="btn small" aria-label="More" :step="() => change(1)">+</HoldButton>
            </div>
            <ul class="details">
              <li><span>After losing a player, it protects</span><span>{{ pullBack(g) }} more</span></li>
              <li><span>The most a club can lose</span><span>{{ size.lose }}</span></li>
              <li><span>Each new club picks</span><span>{{ size.picks ? `about ${size.picks} players` : 'nobody' }}</span></li>
            </ul>
            <p class="note">Only players under contract, or whose clubs still hold their rights, can be chosen. The rest are free agents already.</p>
          </template>
        </template>
      </section>

      <section class="panel">
        <h2>The Draft</h2>
        <template v-if="hasDraft">
          <p class="note">Where the new {{ n === 1 ? 'club picks' : 'clubs pick' }} rookies in {{ g.clock.leagueYear }}. After that they are like everyone else.</p>
          <RadioGroup v-model="plan.roster.rookies" name="rookies" :options="PLACES" />
          <ToggleRow v-model="plan.roster.extraPicks" label="Extra Picks" hint="One more pick for each new club at the end of every round." />
        </template>
        <p v-else class="note">The league has no Draft, so the new clubs sign their rookies like everyone else.</p>
      </section>

      <section class="panel">
        <p class="note">Free agents fill the rest of their rosters, and anyone who can play if it comes to that. Expect a few bad years: good players would rather join an established club.</p>
        <button class="btn go next" @click="router.push({ name: 'expansion-cities', query: route.query })">Pick {{ n === 1 ? 'the City' : 'the Cities' }}</button>
      </section>
    </template>
  </MainScreen>
</template>

<style scoped>
.details + .note { margin-top: 10px; }
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.counts { display: flex; gap: 6px; margin-bottom: 10px; }
.count { flex: 1; min-height: 44px; border: 1px solid var(--panel-light); background: none; color: var(--ink); font: inherit; font-size: 18px; cursor: pointer; }
.count.on { border-color: var(--accent); color: var(--accent); font-weight: bold; }
.stepper { display: grid; grid-template-columns: 1fr auto 36px auto; align-items: center; gap: 8px; margin: 6px 0; }
.stepper small { display: block; font-size: 11px; opacity: 0.75; }
.stepper strong { text-align: center; font-size: 18px; color: var(--accent); }
.stepper .btn { min-width: 44px; }
.next { width: 100%; }
</style>
