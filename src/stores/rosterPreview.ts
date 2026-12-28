import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { RosterProposal } from '@/engine/scouting/rosterPreview'
import { dropLayer, raiseLayer } from '@/utils/layers'

// The Before/After roster (Jeff, Dec 28): one global popup, opened from any trade, signing, draft
// pick, renewal or cut, in front of the choice it belongs to.
export const useRosterPreviewStore = defineStore('rosterPreview', () => {
  const proposal = shallowRef<RosterProposal | null>(null)
  const layer = ref(0)
  const close = () => {
    dropLayer('roster-preview')
    proposal.value = null
  }
  const open = (p: RosterProposal) => {
    proposal.value = p
    layer.value = raiseLayer('roster-preview', close)
  }
  return { proposal, layer, open, close }
})
