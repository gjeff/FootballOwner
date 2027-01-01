<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, shallowReactive, watch } from 'vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { changeList, KNOBS, type FinanceLabConfig, type FinanceYear, type TeamYear } from '@/engine/dev/financeLab'
import type { FinanceLabMessage } from '@/engine/dev/financeLab.worker'
import { METRICS, metricOf, seriesOf, type FinanceMetric } from '@/engine/dev/financeMetrics'
import { REAL_FIGURES, realNear } from '@/engine/dev/financeReal'
import { formatMoney, formatNumber, formatPercent } from '@/utils/format'
import FinanceLabChart from './FinanceLabChart.vue'

// DEV ONLY: the Financial Simulation (Jeff, Jan 1), the money's answer to Simulation Testing. Whole
// leagues run by AI owners for years at a time; change a number, run again and compare, with real
// life beside it. Nothing is saved except the settings on this page, and the game isn't touched.

const STARTS = [
  { id: '1890-new', label: '1890 new league' }, { id: '1920-new', label: '1920 new league' }, { id: '1933-existing', label: '1933 existing league' }, { id: '1933-new', label: '1933 new league' },
  { id: '1966-existing', label: '1966 existing league' }, { id: '1966-new', label: '1966 new league' }, { id: '1983-existing', label: '1983 existing league' }, { id: '1983-new', label: '1983 new league' },
  { id: '2026-existing', label: '2026 existing league' }, { id: '2026-new', label: '2026 new league' },
]
const KEEP = 'football-owner-finance-lab'
const defaults = { start: '1966-existing', years: 15, leagues: 2, seed: 1, quick: true, rules: 30, changes: {} as Record<string, number> }
function remembered() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEEP) ?? '{}') } as typeof defaults
  } catch {
    return { ...defaults }
  }
}
const setup = reactive(remembered())
watch(setup, (v) => { try { localStorage.setItem(KEEP, JSON.stringify(v)) } catch { /* only a convenience */ } })

// ---- The numbers to try ----
const groups = computed(() => [...new Set(KNOBS.map((k) => k.group))].map((g) => ({ name: g, knobs: KNOBS.filter((k) => k.group === g) })))
function change(id: string, raw: string) {
  const v = Number(raw)
  const k = KNOBS.find((x) => x.id === id)!
  const next = { ...setup.changes }
  if (raw.trim() === '' || !Number.isFinite(v) || v === k.now) delete next[id]
  else next[id] = v
  setup.changes = next
}
const changed = computed(() => changeList(setup.changes))
const copied = ref(false)
async function copyChanges() {
  await navigator.clipboard.writeText(changed.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

// ---- Runs ----
interface Run { id: number; label: string; color: string; shown: boolean; leagues: FinanceYear[][]; changes: string; start: string; done: number; total: number; error: string | null }
const COLORS = ['var(--chart-2)', 'var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']
const runs = ref<Run[]>([])
let made = 0
const workers = new Set<Worker>()
const busy = ref(false)
const began = ref(0)
const now = ref(0)
const current = computed(() => (busy.value ? runs.value.find((r) => r.id === made) : undefined))

const named = (c: Record<string, number>) => {
  const ids = Object.keys(c)
  if (!ids.length) return 'As it is now'
  const k = KNOBS.find((x) => x.id === ids[0])!
  return `${k.label} ${c[ids[0]!]}${ids.length > 1 ? ` +${ids.length - 1} more` : ''}`
}
function run() {
  const [year, leagueType] = setup.start.split('-') as [string, 'new' | 'existing']
  const years = Math.max(1, Math.min(150, Math.round(setup.years)))
  const leagues = Math.max(1, Math.min(12, Math.round(setup.leagues)))
  const used = new Set(runs.value.map((r) => r.color))
  const r: Run = {
    id: ++made, label: `${made}. ${named(setup.changes)}`, color: COLORS.find((c) => !used.has(c)) ?? COLORS[made % COLORS.length]!, shown: true,
    leagues: shallowReactive(Array.from({ length: leagues }, () => [] as FinanceYear[])), changes: changed.value, start: `${year} ${leagueType}`, done: 0, total: years * leagues, error: null,
  }
  runs.value.push(r)
  const entry = runs.value.at(-1)!
  // Runs of different leagues don't belong on one chart.
  for (const x of runs.value) if (x.start !== r.start) x.shown = false
  busy.value = true
  began.value = now.value = Date.now()
  picked.value = null
  const queue = Array.from({ length: leagues }, (_, i) => i)
  const next = () => {
    const i = queue.shift()
    if (i === undefined) {
      if (!workers.size) busy.value = false
      return
    }
    const w = new Worker(new URL('../../engine/dev/financeLab.worker.ts', import.meta.url), { type: 'module' })
    workers.add(w)
    const end = (error?: string) => {
      w.terminate()
      workers.delete(w)
      if (error) entry.error = error
      next()
    }
    w.onmessage = (e: MessageEvent<FinanceLabMessage>) => {
      if ('year' in e.data) {
        entry.leagues[i] = [...entry.leagues[i]!, e.data.year]
        entry.done++
        now.value = Date.now()
      } else end('error' in e.data ? e.data.error : undefined)
    }
    w.onerror = (e) => end(e.message || 'The simulation could not start')
    w.postMessage({ startYear: Number(year), leagueType, years, seed: Math.round(setup.seed) + i, quickGames: setup.quick, acceptRules: setup.rules / 100, changes: { ...setup.changes } } satisfies FinanceLabConfig)
  }
  for (let n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, leagues)); n > 0; n--) next()
}
function stop() {
  for (const w of workers) w.terminate()
  workers.clear()
  busy.value = false
}
onUnmounted(stop)
const left = computed(() => {
  const r = current.value
  if (!r?.done) return ''
  const s = ((now.value - began.value) / r.done) * (r.total - r.done) / 1000
  return s > 90 ? `about ${Math.round(s / 60)} minutes left` : `about ${Math.max(1, Math.round(s))} seconds left`
})
const remove = (id: number) => (runs.value = runs.value.filter((r) => r.id !== id))

// ---- Results ----
const real = ref(false)
const metricId = ref('profit')
const metric = computed(() => metricOf(metricId.value))
const shown = computed(() => runs.value.filter((r) => r.shown && r.leagues.some((l) => l.length)))
const lines = computed(() => shown.value.map((r) => ({ label: r.label, color: r.color, points: seriesOf(r.leagues, metric.value, real.value) })))
const years = computed(() => [...new Set(shown.value.flatMap((r) => r.leagues.flatMap((l) => l.map((y) => y.year))))].sort((a, b) => a - b))
const picked = ref<number | null>(null)
const year = computed(() => (picked.value !== null && years.value.includes(picked.value) ? picked.value : (years.value.at(-1) ?? null)))
/** A run that hasn't got that far has nothing to say yet. */
const at = (l: (typeof lines.value)[number]) => { const v = l.points.find((p) => p.year === year.value)?.value; return v === undefined ? '…' : say(metric.value)(v) }
/** Prices in a year, for putting real life in year-2000 dollars too. */
const pricesIn = (y: number) => shown.value.flatMap((r) => r.leagues.flatMap((l) => l)).find((x) => x.year === y)?.prices
const realPoints = computed(() => REAL_FIGURES.filter((f) => f.key === metric.value.real).flatMap((f) => {
  if (!real.value || metric.value.unit !== 'money') return [f]
  const p = pricesIn(f.year)
  return p ? [{ ...f, value: f.value / p }] : []
}))

const say = (m: FinanceMetric) => (v: number) => {
  if (m.unit === 'percent') return formatPercent(v, Math.abs(v) < 0.1 && v !== 0 ? 1 : 0)
  if (m.unit === 'times') return `${v.toFixed(v < 10 ? 1 : 0)}x`
  if (m.unit === 'score') return v.toFixed(0)
  if (m.unit === 'count') return v < 10 && v % 1 ? v.toFixed(1) : formatNumber(Math.round(v))
  return Math.abs(v) < 100 && v % 1 ? `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}` : formatMoney(Math.round(v))
}
const table = computed(() => {
  const y = year.value
  if (y === null) return []
  const rows = METRICS.map((m) => {
    const figure = m.real ? realNear(m.real, y) : null
    const p = figure && real.value && m.unit === 'money' ? pricesIn(figure.year) : 1
    return {
      m, cells: shown.value.map((r) => { const v = seriesOf(r.leagues.map((l) => l.filter((x) => x.year === y)), m, real.value)[0]?.value; return v === undefined ? '' : say(m)(v) }),
      real: figure && p ? { text: say(m)(figure.value / p), year: figure.year, note: figure.note } : null,
    }
  })
  return [...new Set(METRICS.map((m) => m.group))].map((group) => ({ group, rows: rows.filter((r) => r.m.group === group) }))
})
const notes = computed(() => table.value.flatMap((g) => g.rows.flatMap((r) => (r.real ? [{ label: r.m.label, ...r.real }] : []))))

// ---- Team by team ----
const teamRun = ref<number | null>(null)
const teamsOf = computed(() => shown.value.find((r) => r.id === teamRun.value) ?? shown.value.at(-1))
const BY = { team: 'Every team', owner: 'By kind of owner', size: 'By size of home county' } as const
const by = ref<keyof typeof BY>('team')
const TEAM_COLUMNS: { id: string; label: string; of: (t: TeamYear) => number; money?: boolean }[] = [
  { id: 'people', label: 'People', of: (t) => t.people }, { id: 'wins', label: 'Wins', of: (t) => t.wins }, { id: 'attendance', label: 'Crowd', of: (t) => t.attendance },
  { id: 'revenue', label: 'Revenue', of: (t) => t.revenue, money: true }, { id: 'players', label: 'Players', of: (t) => t.players, money: true }, { id: 'profit', label: 'Profit', of: (t) => t.profit, money: true },
  { id: 'cash', label: 'Cash', of: (t) => t.cash, money: true }, { id: 'value', label: 'Value', of: (t) => t.value, money: true },
]
const OWNERS: Record<string, string> = { shrewd: 'Shrewd', steady: 'Steady', bigSpender: 'Big spender', pennyPincher: 'Penny pincher', reckless: 'Reckless' }
const sortBy = ref('profit')
const teamRows = computed(() => {
  const r = teamsOf.value
  if (!r || year.value === null) return []
  const books = r.leagues.map((l) => l.find((y) => y.year === year.value)).filter((y) => !!y)
  const scale = (y: FinanceYear, money?: boolean) => (real.value && money ? 1 / y.prices : 1)
  const cells = (y: FinanceYear, t: TeamYear) => TEAM_COLUMNS.map((c) => c.of(t) * scale(y, c.money))
  let rows: { key: string; name: string; note: string; values: number[] }[]
  if (by.value === 'team') rows = (books[0]?.teams ?? []).map((t) => ({ key: t.id, name: t.name, note: `${OWNERS[t.owner ?? ''] ?? ''} · ${t.rating}`, values: cells(books[0]!, t) }))
  else {
    const buckets = new Map<string, number[][]>()
    for (const y of books) {
      const order = [...y.teams].sort((a, b) => b.people - a.people)
      for (const t of y.teams) {
        const third = Math.floor((3 * order.indexOf(t)) / order.length)
        const key = by.value === 'owner' ? (OWNERS[t.owner ?? ''] ?? '') : ['Biggest third', 'Middle third', 'Smallest third'][third]!
        buckets.set(key, [...(buckets.get(key) ?? []), cells(y, t)])
      }
    }
    rows = [...buckets].map(([name, v]) => ({ key: name, name, note: `${v.length} teams`, values: TEAM_COLUMNS.map((_, i) => v.reduce((a, x) => a + x[i]!, 0) / v.length) }))
  }
  const i = TEAM_COLUMNS.findIndex((c) => c.id === sortBy.value)
  return rows.sort((a, b) => b.values[i]! - a.values[i]!)
})
const cell = (i: number, v: number) => (TEAM_COLUMNS[i]!.money ? formatMoney(Math.round(v)) : TEAM_COLUMNS[i]!.id === 'wins' ? v.toFixed(by.value === 'team' ? 0 : 1) : formatNumber(Math.round(v)))

// ---- Export ----
function exportCsv() {
  const out: string[] = []
  for (const r of shown.value) r.leagues.forEach((l, n) => l.forEach((y) => y.teams.forEach((t) => {
    const { league: leagueMoney, ...team } = t
    const row = { run: r.label, league: n + 1, year: y.year, prices: y.prices, ...team, leagueMoney, ...Object.fromEntries(Object.entries(y.league).map(([k, v]) => [`league_${k}`, v])) }
    if (!out.length) out.push(Object.keys(row).join(','))
    out.push(Object.values(row).map((v) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : (v ?? ''))).join(','))
  })))
  const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'finance-simulation.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <section class="panel">
    <h3 class="title">Financial Simulation</h3>
    <p class="hint">Whole leagues run by AI owners. Change a number, run again, compare. Nothing touches your game.</p>
    <div class="grid">
      <label class="wide">League <select v-model="setup.start" class="chip"><option v-for="s in STARTS" :key="s.id" :value="s.id">{{ s.label }}</option></select></label>
      <label>Years <input v-model.number="setup.years" type="number" min="1" max="150" class="num" /></label>
      <label>Leagues to average <input v-model.number="setup.leagues" type="number" min="1" max="12" class="num" /></label>
      <label>Seed <input v-model.number="setup.seed" type="number" class="num" /></label>
      <label>Rule proposals accepted, % <input v-model.number="setup.rules" type="number" min="0" max="100" class="num" /></label>
      <label class="check wide"><input v-model="setup.quick" type="checkbox" /> Quick games: made-up scores, nearly the same money, twice as fast</label>
    </div>
    <div class="actions">
      <button v-if="!busy" class="btn primary" @click="run">Run: {{ named(setup.changes) }}</button>
      <button v-else class="btn" @click="stop">Stop</button>
    </div>
    <template v-if="current">
      <p class="hint">{{ current.done }} of {{ current.total }} league years{{ left ? ` · ${left}` : ' · starting' }}</p>
      <div class="bar"><div :style="{ width: `${(100 * current.done) / current.total}%` }" /></div>
    </template>
  </section>

  <CollapsibleSection id="knobs" :title="`Numbers to Try${Object.keys(setup.changes).length ? ` (${Object.keys(setup.changes).length} changed)` : ''}`">
    <p class="hint">Leave a box empty to keep what the game uses now.</p>
    <div v-for="g in groups" :key="g.name" class="knobs">
      <h4>{{ g.name }}</h4>
      <label v-for="k in g.knobs" :key="k.id" class="knob" :class="{ on: setup.changes[k.id] !== undefined }">
        <span>{{ k.label }}<small v-if="k.note">{{ k.note }}</small></span>
        <input type="number" step="any" class="num" :value="setup.changes[k.id] ?? ''" :placeholder="k.now === null ? 'as set' : String(k.now)" @change="change(k.id, ($event.target as HTMLInputElement).value)" />
      </label>
    </div>
    <template v-if="changed">
      <pre class="list">{{ changed }}</pre>
      <div class="actions"><button class="btn small" @click="copyChanges">{{ copied ? 'Copied' : 'Copy the Changes' }}</button><button class="btn small" @click="setup.changes = {}">Clear All</button></div>
    </template>
  </CollapsibleSection>

  <section v-if="runs.length" class="panel">
    <h3 class="title">Runs</h3>
    <div v-for="r in runs" :key="r.id" class="run">
      <label class="check"><input v-model="r.shown" type="checkbox" /><i :style="{ background: r.color }" /><span>{{ r.label }}<small>{{ r.start }} · {{ r.leagues.length }} league{{ r.leagues.length === 1 ? '' : 's' }}{{ r.done < r.total && !(busy && current?.id === r.id) ? ' · stopped early' : '' }}</small><small v-if="r.error" class="error">{{ r.error }}</small></span></label>
      <button v-if="current?.id !== r.id" class="btn small" :aria-label="`Remove ${r.label}`" @click="remove(r.id)">✕</button>
    </div>
  </section>

  <template v-if="shown.length && year !== null">
    <section class="panel">
      <div class="inline">
        <select v-model="metricId" class="chip grow" aria-label="Number to chart">
          <optgroup v-for="g in table" :key="g.group" :label="g.group"><option v-for="r in g.rows" :key="r.m.id" :value="r.m.id">{{ r.m.label }}</option></optgroup>
        </select>
        <select v-model="real" class="chip" aria-label="Dollars"><option :value="false">That year's dollars</option><option :value="true">2000 dollars</option></select>
      </div>
      <p class="readout"><strong>{{ year }}</strong><span v-for="l in lines" :key="l.label"><i :style="{ background: l.color }" />{{ at(l) }}</span></p>
      <FinanceLabChart :lines="lines" :real="realPoints" :format="say(metric)" :year="year" @pick="picked = $event" />
      <p class="hint">Tap a year to see it below.<template v-if="metric.team"> The band is the middle half of the teams in the last run.</template><template v-if="realPoints.some((r) => r.year >= years[0]! && r.year <= years.at(-1)!)"> ◆ is real life.</template></p>
    </section>

    <section class="panel">
      <h3 class="title">{{ year }}</h3>
      <div class="scroll">
        <table>
          <thead><tr><th></th><th v-for="r in shown" :key="r.id"><i :style="{ background: r.color }" />{{ r.id }}</th><th>Real life</th></tr></thead>
          <tbody v-for="g in table" :key="g.group">
            <tr class="group"><td :colspan="shown.length + 2">{{ g.group }}</td></tr>
            <tr v-for="r in g.rows" :key="r.m.id" :class="{ part: r.m.part, on: r.m.id === metricId }" @click="metricId = r.m.id">
              <td>{{ r.m.label }}</td><td v-for="(c, i) in r.cells" :key="i">{{ c }}</td><td class="dim">{{ r.real ? `${r.real.text} (${r.real.year})` : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hint">Tap a line to chart it.</p>
    </section>

    <CollapsibleSection v-if="notes.length" id="real" title="Where the Real Numbers Come From">
      <p v-for="n in notes" :key="n.label" class="hint"><strong>{{ n.label }}, {{ n.year }}:</strong> {{ n.note }}</p>
    </CollapsibleSection>

    <section class="panel">
      <h3 class="title">Teams in {{ year }}</h3>
      <div class="inline">
        <select v-if="shown.length > 1" :value="teamsOf?.id" class="chip grow" aria-label="Run" @change="teamRun = Number(($event.target as HTMLSelectElement).value)"><option v-for="r in shown" :key="r.id" :value="r.id">{{ r.label }}</option></select>
        <select v-model="by" class="chip grow" aria-label="Group teams"><option v-for="(label, k) in BY" :key="k" :value="k">{{ label }}</option></select>
      </div>
      <div class="scroll">
        <table>
          <thead><tr><th></th><th v-for="c in TEAM_COLUMNS" :key="c.id" class="tap" :class="{ sorted: sortBy === c.id }" @click="sortBy = c.id">{{ c.label }}</th></tr></thead>
          <tbody><tr v-for="t in teamRows" :key="t.key"><td>{{ t.name }}<small>{{ t.note }}</small></td><td v-for="(v, i) in t.values" :key="i" :class="{ bad: v < 0 }">{{ cell(i, v) }}</td></tr></tbody>
        </table>
      </div>
      <p v-if="by === 'team' && (teamsOf?.leagues.length ?? 0) > 1" class="hint">The first league of the run.</p>
      <div class="actions"><button class="btn small" @click="exportCsv">Every Team and Year as CSV</button></div>
    </section>
  </template>
</template>

<style scoped>
.error, td.bad { color: var(--bad); }
.title { margin: 0 0 4px; color: var(--accent); font-size: 14px; }
h4 { margin: 10px 0 2px; font-size: 12px; color: var(--accent); }
.hint { font-size: 12px; opacity: 0.8; margin: 2px 0 8px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; font-size: 12px; align-items: end; }
.grid label { display: grid; gap: 2px; }
.wide { grid-column: 1 / -1; }
.grid label.check, .check { display: flex; align-items: center; gap: 6px; }
.num, .chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; font-size: 12px; padding: 4px 6px; box-sizing: border-box; color-scheme: dark; min-width: 0; }
.num { width: 100%; }
.actions, .inline { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; }
.grow { flex: 1; }
.bar { height: 6px; background: var(--panel-light); }
.bar > div { height: 100%; background: var(--accent); }
.knob { display: grid; grid-template-columns: minmax(0, 1fr) 110px; gap: 8px; align-items: center; font-size: 12px; padding: 3px 0; }
.knob.on .num { border-color: var(--accent); }
small { display: block; font-size: 11px; opacity: 0.7; }
.list { white-space: pre-wrap; font: inherit; font-size: 12px; margin: 10px 0 0; }
.run { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; font-size: 12px; }
i { display: inline-block; width: 10px; height: 10px; margin-right: 4px; flex: none; }
.readout { display: flex; flex-wrap: wrap; gap: 2px 12px; margin: 0 0 4px; font-size: 13px; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: 12px; width: 100%; }
th, td { padding: 3px 6px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--panel-light); }
th:first-child, td:first-child { text-align: left; white-space: normal; }
tr.group td { color: var(--accent); padding-top: 8px; }
tr.part td:first-child { padding-left: 16px; opacity: 0.85; }
tr.on td { background: var(--panel-light); }
tbody tr:not(.group) { cursor: pointer; }
.tap { cursor: pointer; }
.sorted { color: var(--accent); }
.dim { opacity: 0.8; }
</style>
