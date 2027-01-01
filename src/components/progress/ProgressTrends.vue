<script setup lang="ts">
import { computed, ref } from 'vue'
import ProgressChart from '@/components/charts/ProgressChart.vue'
import { benchmarkFor, benchmarkYears, crossedIn, progress, verdictOf, type Measure, type ProgressPoint, type Scope } from '@/engine/season/progress'
import { isExistingLeague } from '@/engine/league/defaults'
import { useGameStore } from '@/stores/game'
import { formatMoney, formatNumber, formatPercent, ordinal } from '@/utils/format'

// Finances and Popularity on the Progress screen (Jeff, Dec 30): the main numbers, each with how
// good it is, and the years behind the one that's picked.
const props = defineProps<{ view: 'finances' | 'popularity'; /** The number to open on. */ show?: string }>()

const store = useGameStore()
const g = computed(() => store.game)

interface Metric { id: string; scope: Scope; measure: Measure; title: string; about: string }
const FINANCES: Record<'team' | 'league', Metric[]> = {
  team: [
    { id: 'value', scope: 'team', measure: 'value', title: 'Franchise Value', about: 'What your franchise would sell for: the business, the stadium if you own it, and cash, less what you owe.' },
    { id: 'profit', scope: 'team', measure: 'profit', title: 'Profit', about: 'What was left of each year\'s revenue after all expenses. Stadium projects aren\'t counted.' },
    { id: 'revenue', scope: 'team', measure: 'revenue', title: 'Revenue', about: 'Everything your franchise took in each year.' },
  ],
  league: [
    { id: 'value', scope: 'league', measure: 'value', title: 'League Value', about: 'What all the league\'s franchises are worth together. Adding strong teams adds to it.' },
    { id: 'profit', scope: 'league', measure: 'profit', title: 'Profit', about: 'What the league and all its franchises kept between them each year.' },
    { id: 'revenue', scope: 'league', measure: 'revenue', title: 'Revenue', about: 'Everything the league and all its franchises took in each year.' },
  ],
}
const POPULARITY: Metric[] = [
  { id: 'team', scope: 'team', measure: 'fans', title: 'Your Fans', about: 'Everyone who follows your team, casual and die-hard, at home and around the country.' },
  { id: 'league', scope: 'league', measure: 'share', title: 'The League', about: 'League fans as a share of all the country\'s football fans.' },
  { id: 'sport', scope: 'sport', measure: 'share', title: 'Football', about: 'Football fans as a share of everyone in the country.' },
]
const scope = ref<'team' | 'league'>('team')
const metrics = computed(() => (props.view === 'finances' ? FINANCES[scope.value] : POPULARITY))
const picked = ref((metrics.value.find((m) => m.id === props.show) ?? metrics.value[0]!).id)
const metric = computed(() => metrics.value.find((m) => m.id === picked.value) ?? metrics.value[0]!)
const series = computed(() => new Map(metrics.value.map((m) => [m.id, progress(g.value, m.scope, m.measure)])))
const points = computed(() => series.value.get(metric.value.id)!)
const now = computed(() => points.value.at(-1))
const last = (m: Metric) => series.value.get(m.id)!.at(-1)

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : formatNumber(n))
const formatOf = (m: Metric) => (v: number) => (m.measure === 'share' ? formatPercent(v, 1) : m.measure === 'fans' ? short(v) : formatMoney(v))
const format = computed(() => formatOf(metric.value))

const WORDS = { great: 'Great', good: 'Good', average: 'About average', behind: 'Behind', poor: 'Far behind' } as const
const TONE = { great: 'good', good: 'good', average: '', behind: 'bad', poor: 'bad' } as const
const verdict = (p?: ProgressPoint) => (p?.percentile === undefined ? null : verdictOf(p.percentile))

// ---- What the numbers say ----

const story = computed(() => {
  const p = now.value
  if (!p) return []
  const out: string[] = []
  if (p.percentile !== undefined) {
    out.push(`Ahead of ${p.percentile}% of simulated ${metric.value.scope === 'team' ? 'owners' : 'leagues'} at this point.`)
    const c = crossedIn(points.value)
    if (c) out.push(c.ahead ? `You passed the average in ${c.year}.` : `You fell behind the average in ${c.year}.`)
    else if (points.value.length > 1) out.push(p.percentile >= 50 ? 'You have been ahead of the average all along.' : 'You have been behind the average so far.')
  }
  if (p.place) {
    const first = points.value.find((x) => x.value) ?? p
    out.push(`${ordinal(p.place)} of the league's ${p.of} teams${first.place && first !== p ? `, from ${ordinal(first.place)} in ${first.year}` : ''}.`)
  }
  return out
})

const BY = [{ id: 'amount', label: 'Amount' }, { id: 'percentile', label: 'Percentile' }, { id: 'place', label: 'League rank' }] as const
const by = ref<(typeof BY)[number]['id']>('amount')
const ways = computed(() => BY.filter((b) => b.id === 'amount' || points.value.some((p) => (b.id === 'percentile' ? p.percentile !== undefined : p.place !== undefined))))
const way = computed(() => (ways.value.some((w) => w.id === by.value) ? by.value : 'amount'))

const FEW = 10
const more = ref(false)
const listed = computed(() => { const r = [...points.value].reverse(); return more.value ? r : r.slice(0, FEW) })

// ---- What "average" means ----

const b = computed(() => benchmarkFor(g.value))
const beyond = computed(() => (b.value && now.value && now.value.percentile === undefined ? g.value.league.foundedYear + benchmarkYears(b.value) - 1 : null))
</script>

<template>
  <div class="trends">
    <div v-if="view === 'finances'" class="tabs">
      <button class="chip" :class="{ active: scope === 'team' }" :aria-pressed="scope === 'team'" @click="scope = 'team'">My Team</button>
      <button class="chip" :class="{ active: scope === 'league' }" :aria-pressed="scope === 'league'" @click="scope = 'league'">League</button>
    </div>

    <section v-if="!now" class="panel"><p class="note">The numbers start when the first League Year is over.</p></section>
    <template v-else>
      <div class="tiles">
        <button v-for="m in metrics" :key="m.id" class="tile" :class="{ active: metric.id === m.id }" :aria-pressed="metric.id === m.id" @click="picked = m.id">
          <span class="t">{{ m.title }}</span>
          <strong>{{ last(m) ? formatOf(m)(last(m)!.value) : '' }}</strong>
          <span v-if="verdict(last(m))" :class="TONE[verdict(last(m))!]">{{ WORDS[verdict(last(m))!] }}</span>
          <span v-else-if="last(m)?.place">{{ ordinal(last(m)!.place!) }} of {{ last(m)!.of }}</span>
        </button>
      </div>

      <section class="panel">
        <h2>{{ metric.title }}</h2>
        <p class="big">{{ format(now.value) }} <span v-if="now.percentile !== undefined">{{ ordinal(now.percentile) }} percentile</span></p>
        <p class="say">{{ story.join(' ') }}</p>
        <div v-if="ways.length > 1" class="tabs">
          <button v-for="w in ways" :key="w.id" class="chip" :class="{ active: way === w.id }" :aria-pressed="way === w.id" @click="by = w.id">{{ w.label }}</button>
        </div>
        <ProgressChart :key="`${scope}-${metric.id}-${way}`" :points="points" :by="way" :format="format" :label="metric.title" :average="metric.scope === 'team' ? 'Average owner' : 'Average league'" />
        <p class="note">{{ metric.about }}</p>
      </section>

      <section class="panel">
        <h2>Year by Year</h2>
        <table>
          <thead><tr><th>Year</th><th>{{ metric.title }}</th><th v-if="points.some((p) => p.percentile !== undefined)">Percentile</th><th v-if="now.place">Rank</th></tr></thead>
          <tbody>
            <tr v-for="p in listed" :key="p.year">
              <td>{{ p.year }}</td><td>{{ format(p.value) }}</td>
              <td v-if="points.some((x) => x.percentile !== undefined)" :class="verdict(p) ? TONE[verdict(p)!] : ''">{{ p.percentile === undefined ? '' : ordinal(p.percentile) }}</td>
              <td v-if="now.place">{{ p.place ? ordinal(p.place) : '' }}</td>
            </tr>
          </tbody>
        </table>
        <button v-if="points.length > FEW" class="btn small" @click="more = !more">{{ more ? 'Show fewer' : 'Show every year' }}</button>
        <p v-if="view === 'popularity'" class="note">Counted as each League Year opens.</p>
      </section>

      <section v-if="b" class="panel">
        <h2>What's Average?</h2>
        <p class="note">
          The game played {{ b.runs }} {{ isExistingLeague(g) ? 'existing' : 'new' }} {{ g.league.foundedYear }} leagues on its own, {{ b.teams }} teams each, with every team run by a computer owner.
          Your percentile is how many of those {{ metric.scope === 'team' ? 'teams' : 'leagues' }} you're ahead of at the same point.
          <template v-if="metric.scope === 'team'">Big markets start ahead and small ones behind, so watch which way you're moving.</template>
          <template v-else>With so few leagues, read this one as a rough guide.</template>
          <template v-if="metric.scope !== 'sport' && metric.measure !== 'share' && metric.measure !== 'fans'"> Money is adjusted for inflation before it's compared.</template>
        </p>
        <p v-if="beyond" class="note">They were played through {{ beyond }}, so there's no percentile after that.</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
.tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.tile { display: grid; align-content: start; gap: 4px; padding: 8px; background: var(--panel); border: 2px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
.tile.active { border-color: var(--accent); }
.tile strong { font-size: 17px; font-variant-numeric: tabular-nums; }
.good { color: var(--good); }
.bad { color: var(--bad); }
.big { margin: 0; font-size: 26px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.big span { font-size: 15px; color: var(--ink); }
.say { margin: 4px 0 10px; font-size: 13px; line-height: 1.45; }
.note { margin: 6px 0; font-size: 12px; opacity: 0.8; line-height: 1.45; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; margin-bottom: 6px; }
th { font-size: 12px; opacity: 0.8; font-weight: normal; }
th, td { padding: 5px 4px; text-align: right; border-bottom: 1px solid var(--panel-light); }
th:first-child, td:first-child { text-align: left; }
</style>
