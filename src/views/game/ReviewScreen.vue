<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import NewsDialog from '@/components/news/NewsDialog.vue'
import { useAttentionStore } from '@/stores/attention'
import { useGameStore } from '@/stores/game'
import { rankedGames } from '@/engine/news/headlines'
import { recordOf, scoreboardName } from '@/engine/news/review'
import { playersOfGame } from '@/engine/season/playersOfGame'
import PlayersOfTheGame from '@/components/game/PlayersOfTheGame.vue'
import { formatDate } from '@/utils/format'
import type { NewsItem } from '@/types/events'
import type { ReviewHeadline } from '@/types/review'

// Week in Review, and the same screen after a phase (Jeff, Dec 15): the owner's game and the
// biggest headlines, the scoreboard, then what concerns him, and the rest of the league for
// those who want it. Shown once after advancing; the Overview can open it again.

const router = useRouter()
const store = useGameStore()
const attention = useAttentionStore()
const g = computed(() => store.game)
const review = computed(() => g.value.review ?? null)

const story = (id: string | undefined) => g.value.events.news.find((n) => n.id === id) ?? null
const desk = computed(() => (review.value?.desk ?? []).map(story).filter((n): n is NewsItem => !!n))
const light = computed(() => story(review.value?.light))

/** Away on top and home below, as on the game screen. */
const scoreboard = computed(() => {
  if (review.value?.kind !== 'week' || g.value.season?.lastWeek?.key !== review.value.key) return []
  return rankedGames(g.value).map(({ g: x, r }) => {
    const row = (side: 0 | 1) => {
      const id = side === 0 ? x.homeId : x.awayId
      return { id, name: scoreboardName(g.value, id), record: x.phase === 'RegularSeason' ? recordOf(g.value, id) : '', score: r.score[side], won: r.winner === side, mine: id === g.value.userFranchiseId }
    }
    return { id: x.id, rows: [row(1), row(0)], note: [r.overtimePeriods ? 'OT' : '', x.neutral ? 'Neutral site' : ''].filter(Boolean).join(' · ') }
  })
})

/** His team's best this week (Jeff, Dec 28). */
const stars = computed(() => {
  const own = scoreboard.value.find((x) => x.rows.some((t) => t.mine))
  return own ? playersOfGame(g.value, own.id) : null
})

const opened = ref<NewsItem | null>(null)
const openGame = (id: string) => router.push({ name: 'game-day', params: { gameId: id }, query: { review: '1' } })
function openHeadline(h: ReviewHeadline) {
  if (h.gameId && scoreboard.value.some((x) => x.id === h.gameId)) void openGame(h.gameId)
  else if (h.newsId) opened.value = story(h.newsId)
}

function done() {
  // What stopped the advance is waiting on the Overview.
  if (store.lastOutcome?.stop.reason === 'decision' && g.value.decisions.length) attention.request('New things need your attention.')
  void router.push({ name: 'game' })
}
</script>

<template>
  <MainScreen :title="review?.title ?? 'In Review'" :subtitle="review ? formatDate(review.date) : undefined">
    <!-- At the top too, for those who only want the headlines (Jeff, Dec 17) -->
    <button class="btn go" @click="done">Close</button>

    <section v-if="review?.headlines.length" class="panel headlines">
      <button v-for="(h, i) in review.headlines" :key="i" class="headline" :class="{ lead: i === 0 }" @click="openHeadline(h)">
        <span class="title">{{ h.headline }}</span>
        <span v-if="h.text" class="text">{{ h.text }}</span>
      </button>
    </section>

    <section v-if="stars" class="panel"><PlayersOfTheGame :players="stars" /></section>

    <section v-if="scoreboard.length" class="panel">
      <h2>Scoreboard</h2>
      <p class="hint">Tap a game to see it.</p>
      <div class="games">
        <button v-for="x in scoreboard" :key="x.id" class="game" @click="openGame(x.id)">
          <span v-for="t in x.rows" :key="t.id" class="team" :class="{ won: t.won, mine: t.mine }">
            <span>{{ t.name }} <span class="record">{{ t.record }}</span></span>
            <span>{{ t.score }}</span>
          </span>
          <span v-if="x.note" class="note">{{ x.note }}</span>
        </button>
      </div>
    </section>

    <section v-if="desk.length" class="panel">
      <h2>On your desk</h2>
      <ul class="list">
        <li v-for="n in desk" :key="n.id"><button class="row" @click="opened = n">{{ n.headline }}</button></li>
      </ul>
    </section>

    <CollapsibleSection v-if="review?.around.length" id="around" title="Around the League">
      <div v-for="x in review.around" :key="x.label" class="group">
        <h3>{{ x.label }}</h3>
        <ul class="moves">
          <li v-for="(t, i) in x.items" :key="i">{{ t }}</li>
        </ul>
      </div>
    </CollapsibleSection>

    <section v-if="light" class="panel">
      <button class="headline" @click="opened = light">
        <span class="kicker">And finally</span>
        <span class="title">{{ light.headline }}</span>
      </button>
    </section>

    <section v-if="!review" class="panel"><p class="hint">Nothing to review yet.</p></section>

    <button class="btn go" @click="done">Close</button>
    <NewsDialog :item="opened" :open="!!opened" @close="opened = null" />
  </MainScreen>
</template>

<style scoped>
.headlines { display: grid; }
.headline { display: grid; gap: 5px; width: 100%; padding: 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.headline + .headline { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--panel-light); }
.title { font-weight: bold; line-height: 1.3; }
.lead .title { font-size: 18px; line-height: 1.25; color: var(--accent); }
.text { font-size: 12px; line-height: 1.45; }
.kicker { font-size: 11px; color: var(--accent); }
.hint { margin: 0 0 8px; font-size: 12px; opacity: 0.8; }
.games { display: grid; }
.game { display: grid; gap: 3px; width: 100%; padding: 8px 0; background: none; border: 0; border-top: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.team { display: flex; justify-content: space-between; opacity: 0.8; }
.team.won { font-weight: bold; opacity: 1; }
.team.mine { color: var(--accent); opacity: 1; }
.record { font-size: 11px; font-weight: normal; opacity: 0.8; }
.note { font-size: 11px; opacity: 0.7; }
.list, .moves { list-style: none; margin: 0; padding: 0; }
.row { width: 100%; padding: 8px 0; background: none; border: 0; border-top: 1px solid var(--panel-light); color: var(--ink); font: inherit; line-height: 1.35; text-align: left; cursor: pointer; }
.group { margin-top: 10px; }
.group h3 { margin: 0 0 4px; font-size: 12px; color: var(--accent); }
.moves li { padding: 4px 0; font-size: 12px; line-height: 1.4; }
</style>
