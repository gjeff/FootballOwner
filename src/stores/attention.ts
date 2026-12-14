import { defineStore } from 'pinia'
import { ref } from 'vue'

// "You have things to look at first" (Jeff, Dec 13): when advancing is asked for while required
// decisions are open, from the Overview's buttons or the menu on any screen, the Overview shows
// the notice and brings its Needs Your Attention section into view.
export const useAttentionStore = defineStore('attention', () => {
  const notice = ref<string | null>(null)
  /** Bumped on every request, so the Overview scrolls again even if the notice is unchanged. */
  const pulse = ref(0)
  const request = (text = 'You have things to look at first.') => {
    notice.value = text
    pulse.value++
  }
  const clear = () => {
    notice.value = null
  }
  return { notice, pulse, request, clear }
})
