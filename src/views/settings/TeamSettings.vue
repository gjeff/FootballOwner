<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import { budgetCosts } from '@/engine/finance/estimators'
import { PHILOSOPHY_KEYS, philosophyLocked, type AllocationKey, type SliderKey } from '@/engine/league/teamSettings'
import type { TeamSettings } from '@/types/game'
import { formatMoney } from '@/utils/format'

// Team Settings (Draft 13 §2): seven groups, nine displayed values. They persist with no
// annual confirmation and guide the GM, scouts and coaches whenever they act. The dotted
// marker on each slider is the league average of the other franchises.

const game = useGameStore()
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
    description: 'The kind of offensive players the GM and scouts look for. Coaches still call plays to suit the players they have.',
    low: 'Running game',
    high: 'Passing game',
  },
  {
    key: 'defensivePhilosophy',
    label: 'Defensive Roster Philosophy',
    description: 'The kind of defensive players the GM and scouts look for.',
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
      <section class="panel">
        <h2>Allocation</h2>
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
      </section>

      <section class="panel">
        <h2>Roster philosophy</h2>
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
      </section>

      <section class="panel">
        <h2>Budgets</h2>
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
      </section>

      <p class="legend">The dotted marker on each slider shows the league average.</p>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.team-settings { display: grid; gap: 12px; }
h2 { margin: 0 0 8px; color: var(--accent); font-size: 15px; text-transform: uppercase; }
.blurb { margin: 0 0 8px; opacity: 0.8; line-height: 1.4; }
.reset { margin-top: 12px; }
.legend { margin: 0; font-size: 12px; opacity: 0.8; text-align: center; }
</style>
