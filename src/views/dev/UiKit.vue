<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import TrendChart from '@/components/charts/TrendChart.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import { useHelpStore } from '@/stores/help'
import { formatMoney } from '@/utils/format'
import SimulationTesting from './SimulationTesting.vue'
import EvaluatorTesting from './EvaluatorTesting.vue'
import RosterLab from './RosterLab.vue'
import FinanceLab from './FinanceLab.vue'

// DEV ONLY: a quick visual check that the carried-over UI kit renders in the new project, plus
// developer test pages. The nav arrows (and swipes) cycle through the pages; add new test
// screens to PAGES.
const PAGES = ['Components', 'Simulation Testing - Gameplay', 'Simulation Testing - Evaluators', 'Roster Lab', 'Financial Simulation'] as const
const page = ref(0)
const pageTitle = computed(() => PAGES[page.value]!)
const step = (d: number) => (page.value = (page.value + d + PAGES.length) % PAGES.length)
const router = useRouter()
const help = useHelpStore()
const slider = ref(50)

const trend = [
  { year: 1890, value: 42000 },
  { year: 1891, value: 51000 },
  { year: 1892, value: 47000 },
  { year: 1893, value: 60000, projected: true },
]
const slices = [
  { key: 'tickets', label: 'Tickets', value: 60, color: 'var(--chart-1)' },
  { key: 'media', label: 'Media', value: 25, color: 'var(--chart-2)' },
  { key: 'other', label: 'Other', value: 15, color: 'var(--chart-3)' },
]
const menu = [
  { action: 'help', label: 'Help' },
  { action: 'exit', label: 'Back to Entry' },
]

function onMenu(action: string) {
  if (action === 'help') help.open('welcome')
  else router.push({ name: 'entry' })
}
</script>

<template>
  <MainScreen title="UI Kit" subtitle="Developer" show-nav :nav-title="pageTitle" show-left-arrow show-right-arrow
    :menu-actions="menu" @menu-action="onMenu" @previous="step(-1)" @next="step(1)">
    <SimulationTesting v-if="page === 1" />
    <EvaluatorTesting v-else-if="page === 2" />
    <RosterLab v-else-if="page === 3" />
    <FinanceLab v-else-if="page === 4" />
    <template v-else>
    <section class="panel">
      <SettingSlider v-model="slider" label="Sample setting" low-label="Low" high-label="High" :baseline="40" />
    </section>
    <section class="panel">
      <TrendChart :points="trend" label="Revenue" :format="(v: number) => formatMoney(v)" />
    </section>
    <section class="panel">
      <DonutChart :slices="slices" center-label="Revenue" center-value="100%" />
    </section>
    </template>
  </MainScreen>
</template>
