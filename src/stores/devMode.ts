import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { settingsStorage } from '@/services/settingsStorage'

// Developer tools in the game itself (Jeff, Dec 15): simulating weeks without playing them.
// On by default in a development build and off in an installed app; a choice made on the Entry
// screen (tap the title seven times) is remembered either way.
export const useDevModeStore = defineStore('devMode', () => {
  const choice = ref<boolean | null>(null)
  const on = computed(() => choice.value ?? import.meta.env.DEV)
  void settingsStorage.load().then((s) => (choice.value ??= s.developerTools))
  function toggle() {
    choice.value = !on.value
    void settingsStorage.save({ developerTools: choice.value })
  }
  return { on, toggle }
})
