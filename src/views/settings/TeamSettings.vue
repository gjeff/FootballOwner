<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { provideAccordion } from '@/components/ui/accordion'
import FanBase from './FanBase.vue'
import TeamIdentity from './TeamIdentity.vue'
import { budgetCosts } from '@/engine/finance/estimators'
import { PHILOSOPHY_KEYS, philosophyLocked, type AllocationKey, type SliderKey } from '@/engine/league/teamSettings'
import type { TeamSettings } from '@/types/game'
import { formatMoney } from '@/utils/format'
import { band } from '@/views/finances/labels'

// Team Settings (Draft 13 §2): seven groups, nine displayed values. They persist with no
// annual confirmation and guide the GM, scouts and coaches whenever they act. The dotted
// marker on each slider is the league average of the other franchises.

const game = useGameStore()
// All sections start collapsed; opening one closes the others.
provideAccordion()
const values = computed(() => game.userTeamSettings)
const league = computed(() => game.leagueSettings)

const ALLOCATION: { key: AllocationKey; label: string }[] = [
  { key: 'offense', label: 'Offense' },
  { key: 'defense', label: 'Defense' },
  { key: 'specialTeams', label: 'Special Teams' },
]

const PHILOSOPHY: { key: SliderKey; label: string; description: string; low: string; high: string }[] = [
  {
    key: 'offensivePhilosophy',
    label: 'Offensive Roster Philosophy',
    description: 'The kind of offensive players the GM and scouts look for. Coaches call plays by their own tendencies, so hire coaches who share your philosophy.',
    low: 'Running game',
    high: 'Passing game',
  },
  {
    key: 'defensivePhilosophy',
    label: 'Defensive Roster Philosophy',
    description: 'The kind of defensive players the GM and scouts look for. How the defense plays is up to your coaches.',
    low: 'Stop the run',
    high: 'Stop the pass',
  },
  {
    key: 'winNowVsFuture',
    label: 'Win Now vs. Future',
    description: 'Whether the organization spends on this season or on development, including how practice time is used.',
    low: 'Win now',
    high: 'Future',
  },
  {
    key: 'depthVsStarPower',
    label: 'Depth vs. Star Power',
    description: 'A deep, balanced roster, or resources concentrated on exceptional and marketable players.',
    low: 'Depth',
    high: 'Star power',
  },
]

// Run-versus-pass preferences lock to all running until the forward pass is legal.
const locked = (key: SliderKey) => PHILOSOPHY_KEYS.includes(key) && !!game.state && philosophyLocked(game.state)
const LOCKED_NOTE = 'All running until the forward pass is legal.'

const costs = computed(() =>
  game.state && values.value ? budgetCosts(game.state, values.value.coachingSupportBudget, values.value.scoutingBudget) : null,
)
// Budgets show their effect on this year's finances as the sliders move (same figures as the
// Franchise Finances tiles: the projection already prices these budgets).
const fin = computed(() => game.userFinances)
const proj = computed(() => game.userProjection)

const leagueCosts = computed(() =>
  game.state && league.value ? budgetCosts(game.state, league.value.coachingSupportBudget, league.value.scoutingBudget) : null,
)

// Player compensation is a finance policy, changed at the Start of League Year like the others.
const leaguePolicies = computed(() => game.leaguePolicies)
const compensationEditable = computed(() => game.phase === 'StartOfLeagueYear')
const compensationText = computed(() =>
  band(fin.value?.policies.playerCompensation ?? 50, [
    'Minimize pay. Prioritize inexpensive players.',
    'Lean toward value over star talent.',
    'Balance player quality, competitive success and cost.',
    'Pay up to attract and keep good players.',
    'Spend whatever it takes to get and keep the best.',
  ]),
)
async function resetBudgets() {
  await game.resetTeamSettings(BUDGET_KEYS)
  if (compensationEditable.value) await game.resetFinancePolicies(['playerCompensation'])
}

const ALLOCATION_KEYS: (keyof TeamSettings)[] = ['allocation']
const STYLE_KEYS: (keyof TeamSettings)[] = PHILOSOPHY.map((p) => p.key)
const BUDGET_KEYS: (keyof TeamSettings)[] = ['coachingSupportBudget', 'scoutingBudget']
</script>

<template>
  <ManagementFrame screen="team-settings">
    <div v-if="values && league" class="team-settings">
      <CollapsibleSection id="allocation" title="Team Philosophy">
        <p class="blurb">
          How strongly the organization favors each unit for salary, draft picks, trades and scouting. A priority, not a payroll
          split: required roles are still filled.
        </p>
        <SettingSlider
          v-for="a in ALLOCATION"
          :key="a.key"
          :label="a.label"
          :model-value="values.allocation[a.key]"
          :baseline="league.allocation[a.key]"
          @update:model-value="game.setTeamAllocation(a.key, $event)"
          @commit="game.save()"
        />
        <button class="btn reset" @click="game.resetTeamSettings(ALLOCATION_KEYS)">Reset to league default</button>
      </CollapsibleSection>

      <CollapsibleSection id="philosophy" title="Roster Construction">
        <SettingSlider
          v-for="p in PHILOSOPHY"
          :key="p.key"
          :label="p.label"
          :description="p.description"
          :model-value="locked(p.key) ? 0 : (values[p.key] as number)"
          :baseline="locked(p.key) ? undefined : (league[p.key] as number)"
          :disabled="locked(p.key)"
          :disabled-note="LOCKED_NOTE"
          :low-label="p.low"
          :high-label="p.high"
          @update:model-value="game.setTeamSetting(p.key, $event)"
          @commit="game.save()"
        />
        <button class="btn reset" @click="game.resetTeamSettings(STYLE_KEYS)">Reset to league default</button>
      </CollapsibleSection>

      <CollapsibleSection id="budgets" title="Budgets">
        <div v-if="fin && proj" class="glance">
          <div>
            <span class="label">{{ fin.closed ? 'Annual profit' : 'Projected profit' }}</span>
            <span class="value" :class="proj.totals.profit < 0 ? 'bad' : 'good'">{{ formatMoney(proj.totals.profit) }}</span>
          </div>
          <div>
            <span class="label">{{ fin.cash < 0 ? 'Debt' : 'Cash balance' }}</span>
            <span class="value" :class="{ bad: fin.cash < 0 }">{{ formatMoney(Math.abs(fin.cash)) }}</span>
          </div>
        </div>
        <SettingSlider
          label="Coaching Support Budget"
          description="Assistants, analysts, conditioning and other support the era allows. Named coaches are paid separately."
          :model-value="values.coachingSupportBudget"
          :baseline="league.coachingSupportBudget"
          low-label="None"
          high-label="Maximum"
          @update:model-value="game.setTeamSetting('coachingSupportBudget', $event)"
          @commit="game.save()"
        />
        <ul v-if="costs && leagueCosts" class="details">
          <li><span>Annual cost</span><span>{{ formatMoney(costs.coachingSupport) }}</span></li>
          <li><span>League average</span><span>{{ formatMoney(leagueCosts.coachingSupport) }}</span></li>
        </ul>
        <SettingSlider
          label="Scouting Budget"
          description="How widely and deeply scouts evaluate players outside the organization."
          :model-value="values.scoutingBudget"
          :baseline="league.scoutingBudget"
          low-label="None"
          high-label="Maximum"
          @update:model-value="game.setTeamSetting('scoutingBudget', $event)"
          @commit="game.save()"
        />
        <ul v-if="costs && leagueCosts" class="details">
          <li><span>Annual cost</span><span>{{ formatMoney(costs.scouting) }}</span></li>
          <li><span>League average</span><span>{{ formatMoney(leagueCosts.scouting) }}</span></li>
        </ul>
        <!-- Player compensation (moved here from Franchise Finances, Jeff Dec 13). Set at the Start of League Year. -->
        <SettingSlider
          v-if="fin && leaguePolicies"
          label="Player Compensation"
          :description="compensationText"
          :model-value="fin.policies.playerCompensation"
          :baseline="leaguePolicies.playerCompensation"
          low-label="Frugal"
          mid-label="Balanced"
          high-label="Lavish"
          :disabled="!compensationEditable"
          disabled-note="Set at the Start of League Year."
          @update:model-value="game.setFinancePolicy('playerCompensation', $event)"
          @commit="game.save()"
        />
        <ul v-if="proj" class="details">
          <li><span>Estimated payroll</span><span>{{ formatMoney(proj.estimate.expenses.players) }}</span></li>
        </ul>
        <p class="hint">Guides free agency, contract talks and trades; your GM decides contract lengths. Not a payroll limit; league rules may impose one.</p>
        <button class="btn reset" @click="resetBudgets">Reset to league default</button>
      </CollapsibleSection>

      <!-- Moved from Franchise Finances (Jeff, Dec 14), with the fan base over time -->
      <CollapsibleSection id="fans" title="Fan Base">
        <FanBase />
      </CollapsibleSection>

      <CollapsibleSection id="identity" title="Team Identity">
        <TeamIdentity />
      </CollapsibleSection>

      <p class="legend">The dotted marker on each slider shows the league average.</p>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.team-settings { display: grid; gap: 12px; }
.blurb { margin: 0 0 8px; opacity: 0.8; line-height: 1.4; }
.reset { margin-top: 12px; }
.hint { margin: 6px 0 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.glance { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--panel-light); }
.glance > div { display: grid; gap: 2px; }
.glance .label { font-size: 11px; text-transform: uppercase; opacity: 0.75; }
.glance .value { font-size: 16px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.glance .value.good { color: var(--good); }
.glance .value.bad { color: var(--bad); }
.legend { margin: 0; font-size: 12px; opacity: 0.8; text-align: center; }
</style>
