<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import DealCard from '@/components/players/DealCard.vue'
import { useGameStore } from '@/stores/game'
import { useDealsStore } from '@/stores/deals'
import { dealView, tradeDecisionView, type DealView } from '@/engine/acquisition/view'

// Results of the owner's requests (Explore Trade Offers, Contract Extension, Positional
// Upgrades) and trade decisions (Player Acquisition §7). Nothing happens unless he accepts one;
// a deal that can no longer be made says so.

const store = useGameStore()
const deals = useDealsStore()

const decision = computed(() => (deals.decisionId ? store.game.decisions.find((d) => d.id === deals.decisionId) ?? null : null))
const view = computed<{ title: string; intro: string; cards: DealView[]; none: string | null } | null>(() => {
  if (deals.result) {
    const g = store.game
    const extending = deals.result.deals[0]?.kind === 'extend'
    return { title: deals.title, intro: extending ? 'What he would sign for today, counting from this season. Your GM has his opinion, but it is your call.' : (deals.result.note ?? 'Your GM reports back.') + ' Nothing happens unless you accept.', cards: deals.result.deals.map((d) => dealView(g, d)), none: deals.result.none }
  }
  const d = decision.value
  const v = d ? tradeDecisionView(store.game, d) : null
  return v ? { title: v.title, intro: v.intro, cards: v.deals, none: null } : null
})
const action = (c: DealView) => (c.kind === 'trade' ? 'Accept' : c.kind === 'sign' ? 'Sign' : 'Extend')

const confirming = ref<number | null>(null)
const failed = ref(false)
watch(view, (v) => { if (!v) confirming.value = null })
async function choose() {
  const i = confirming.value
  confirming.value = null
  if (i === null) return
  if (deals.result) {
    const ok = await store.acceptDeal(deals.result.deals[i]!)
    if (!ok) failed.value = true
    else deals.close()
  } else if (decision.value) {
    await store.chooseTrade(decision.value.id, i)
    deals.close()
  }
}
async function decline() {
  if (decision.value) await store.chooseTrade(decision.value.id, null)
  deals.close()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="view" class="overlay" :style="{ zIndex: deals.layer }" @click.self="deals.close()">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="view.title">
        <header class="top">
          <div class="title">
            <h2>{{ view.title }}</h2>
            <button class="close" aria-label="Close" @click="deals.close()">✕</button>
          </div>
          <p class="sub">{{ view.intro }}</p>
        </header>
        <div class="body">
          <p v-if="view.none" class="none">{{ view.none }}</p>
          <DealCard v-for="(c, i) in view.cards" :key="i" :deal="c" :action="action(c)" :busy="store.busy" @choose="confirming = i" />
        </div>
        <footer v-if="decision" class="foot">
          <button class="btn" :disabled="store.busy" @click="decline">Decline</button>
        </footer>
      </div>
    </div>

    <PixelDialog :open="confirming !== null" title="Confirm" :layer="deals.layer + 1" @close="confirming = null">
      <p v-if="confirming !== null && view">{{ view.cards[confirming]!.title }}{{ view.cards[confirming]!.terms ? `: ${view.cards[confirming]!.terms}` : '' }}?</p>
      <template #footer>
        <button class="btn" @click="confirming = null">Cancel</button>
        <button class="btn" @click="choose">Confirm</button>
      </template>
    </PixelDialog>
    <PixelDialog :open="failed" title="No longer available" :layer="deals.layer + 1" @close="failed = false">
      <p>Things have changed since your GM reported: that deal can't be made now. Ask again for current options.</p>
      <template #footer>
        <button class="btn" @click="failed = false">OK</button>
      </template>
    </PixelDialog>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 8px; }
.sheet {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  width: min(560px, 100%); max-height: min(94vh, 100%); display: flex; flex-direction: column; min-height: 0;
}
.top { padding: 10px 12px 8px; border-bottom: 2px solid var(--panel-light); flex: none; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 16px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.sub { margin: 4px 0 0; font-size: 11px; opacity: 0.8; line-height: 1.4; }
.body { overflow-y: auto; padding: 4px 12px 14px; min-height: 0; }
.none { font-size: 13px; line-height: 1.4; }
.foot { padding: 8px 12px; border-top: 2px solid var(--panel-light); display: flex; justify-content: flex-end; flex: none; }
</style>
