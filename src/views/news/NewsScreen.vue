<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '@/stores/game'
import MainScreen from '@/components/layout/MainScreen.vue'
import NewsDialog from '@/components/news/NewsDialog.vue'
import { getEventDefinition } from '@/data/events'
import { NEWS_UI } from '@/data/news'
import { formatDate } from '@/utils/format'
import type { InnovationHistoryEntry, NewsItem } from '@/types/events'

// News & Innovations (Events & News §24.11-§24.13): reachable from the menu at any time, never
// part of a phase, and nothing here needs acknowledging.

const game = useGameStore()
const router = useRouter()

const tab = ref<'news' | 'innovations'>('news')

type Filter = 'all' | 'breaking' | 'mine' | 'others' | 'league' | 'world' | 'real'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'breaking', label: 'Breaking' },
  { id: 'mine', label: 'Your team' },
  { id: 'others', label: 'Other teams' },
  { id: 'league', label: 'League' },
  { id: 'world', label: 'World' },
  { id: 'real', label: 'Real life' },
]
const filter = ref<Filter>('all')
const userTeamId = computed(() => game.state?.userFranchiseId)

function matches(n: NewsItem, f: Filter): boolean {
  switch (f) {
    case 'breaking': return n.display !== 'normal'
    case 'mine': return n.teamId === userTeamId.value
    case 'others': return !!n.teamId && n.teamId !== userTeamId.value
    case 'league': return n.category === 'league'
    case 'world': return (n.category === 'world' && n.kind !== 'REAL_LIFE') || n.category === 'innovation'
    case 'real': return n.kind === 'REAL_LIFE'
    default: return true
  }
}
const stories = computed(() => game.news.filter((n) => matches(n, filter.value)))

// Innovations: the ten most recent, plus earlier ones important enough to remember.
const showAll = ref(false)
const innovations = computed(() => {
  const all = game.innovationHistory
  if (showAll.value) return all
  return all.filter((h, i) => i < NEWS_UI.recentInnovations || h.historicalImportance >= NEWS_UI.historicalImportanceThreshold)
})
const hidden = computed(() => game.innovationHistory.length - innovations.value.length)

const opened = ref<NewsItem | null>(null)

/** Innovations keep only a summary, so their details come from the catalog. */
function innovationItem(h: InnovationHistoryEntry): NewsItem {
  const def = getEventDefinition(h.definitionId)
  return {
    id: `innovation-${h.definitionId}`,
    headline: h.headline,
    description: def?.descriptions?.[0] ?? '',
    historicalComment: def?.historicalComment,
    category: 'innovation',
    year: h.year,
    phase: 'StartOfLeagueYear',
    date: String(h.year),
    display: 'normal',
    presentedIn: '',
    relevance: 0,
  }
}

/** Reading a story here takes it off the ticker too. */
function open(n: NewsItem) {
  opened.value = n
  void game.readNews(n.id)
}

/** Previous and Next step through the list on screen (filtered news, or the innovations shown), wrapping around. */
const openList = computed<NewsItem[]>(() => (tab.value === 'news' ? stories.value : innovations.value.map(innovationItem)))
function turn(by: 1 | -1) {
  const list = openList.value
  const i = list.findIndex((n) => n.id === opened.value?.id)
  if (list.length) open(list[(i + by + list.length) % list.length]!)
}
</script>

<template>
  <MainScreen title="News & Innovations" :subtitle="`${game.state?.clock.leagueYear ?? ''}`">
    <div class="top-row">
      <button class="btn small" @click="router.back()">Back</button>
      <div class="tabs" role="tablist">
        <button class="btn small" role="tab" :class="{ active: tab === 'news' }" :aria-selected="tab === 'news'" @click="tab = 'news'">Recent News</button>
        <button class="btn small" role="tab" :class="{ active: tab === 'innovations' }" :aria-selected="tab === 'innovations'" @click="tab = 'innovations'">Innovations</button>
      </div>
    </div>

    <section v-if="tab === 'news'" class="panel">
      <div class="filters">
        <button v-for="f in FILTERS" :key="f.id" class="chip" :class="{ active: filter === f.id }" @click="filter = f.id">{{ f.label }}</button>
      </div>
      <ul v-if="stories.length" class="list">
        <li v-for="n in stories" :key="n.id">
          <button class="row" @click="open(n)">
            <span class="headline"><span v-if="n.display !== 'normal'" class="flag">●</span> {{ n.headline }}</span>
            <span class="meta">{{ formatDate(n.date) }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="note">No news here yet.</p>
    </section>

    <section v-else class="panel">
      <ul v-if="innovations.length" class="list">
        <li v-for="h in innovations" :key="h.definitionId">
          <button class="row" @click="opened = innovationItem(h)">
            <span class="headline"><span class="year">{{ h.year }}</span> {{ h.headline }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="note">No innovations yet.</p>
      <button v-if="hidden > 0 || showAll" class="btn small" @click="showAll = !showAll">{{ showAll ? 'Show fewer' : `Show all (${hidden} more)` }}</button>
    </section>

    <NewsDialog :item="opened" :open="!!opened" :show-next="openList.length > 1" @close="opened = null" @next="turn(1)" @previous="turn(-1)" />
  </MainScreen>
</template>

<style scoped>
.top-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.tabs { display: flex; gap: 6px; }
.tabs .active, .chip.active { color: var(--accent); border-color: var(--accent); }
.filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 2px 8px; cursor: pointer; }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.row {
  width: 100%;
  display: grid;
  gap: 2px;
  text-align: left;
  background: none;
  border: 0;
  border-bottom: 1px solid var(--panel-light);
  color: var(--ink);
  font: inherit;
  padding: 6px 0;
  cursor: pointer;
}
.meta { font-size: 11px; opacity: 0.7; }
.flag { color: var(--bad); }
.year { color: var(--accent); margin-right: 6px; }
.note { margin: 0; opacity: 0.8; font-size: 12px; }
</style>
