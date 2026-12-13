<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { provideAccordion } from '@/components/ui/accordion'
import { budgetCosts } from '@/engine/finance/estimators'
import { PHILOSOPHY_KEYS, philosophyLocked, type AllocationKey, type SliderKey } from '@/engine/league/teamSettings'
import type { TeamSettings } from '@/types/game'
import { formatMoney } from '@/utils/format'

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
        <button class="btn reset" @click="game.resetTeamSettings(BUDGET_KEYS)">Reset to league default</button>
      </CollapsibleSection>

      <p class="legend">The dotted marker on each slider shows the league average.</p>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.team-settings { display: grid; gap: 12px; }
.blurb { margin: 0 0 8px; opacity: 0.8; line-height: 1.4; }
.reset { margin-top: 12px; }
.glance { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--panel-light); }
.glance > div { display: grid; gap: 2px; }
.glance .label { font-size: 11px; text-transform: uppercase; opacity: 0.75; }
.glance .value { font-size: 16px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.glance .value.good { color: var(--good); }
.glance .value.bad { color: var(--bad); }
.legend { margin: 0; font-size: 12px; opacity: 0.8; text-align: center; }
</style>
