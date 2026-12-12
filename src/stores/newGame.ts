import { defineStore } from 'pinia'
import { cityAbbreviation } from '@/engine/league/teamNames'
import { computed, ref } from 'vue'
import { getEra, maxTeams } from '@/data/eras'
import { getCity } from '@/data/cities'
import { buildOptions, DEFAULT_INVOLVEMENT } from '@/engine/league/difficulty'
import type { Difficulty, GameOptions, PersonnelInvolvement } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'

const DEFAULT_YEAR = 1890

export const useNewGameStore = defineStore('newGame', () => {
  const startYear = ref(DEFAULT_YEAR)
  const cityId = ref<string | null>(null)
  const teamLocationName = ref('')
  const mascotName = ref('')
  const abbreviation = ref('')
  const leagueName = ref(getEra(DEFAULT_YEAR).leagueName)
  const teamCount = ref(getEra(DEFAULT_YEAR).teams.default)
  const difficulty = ref<Difficulty>('normal')
  const options = ref<GameOptions>(buildOptions('normal', getEra(DEFAULT_YEAR)))

  const era = computed(() => getEra(startYear.value))

  function setYear(year: number) {
    startYear.value = year
    leagueName.value = era.value.leagueName
    teamCount.value = era.value.teams.default
    cityId.value = null // the city pool depends on the era
    rebuildOptions()
  }

  /** As the first draft: a new era re-derives the options (capital is in that era's dollars). */
  function rebuildOptions() {
    const preset = difficulty.value === 'custom' ? 'normal' : difficulty.value
    options.value = buildOptions(preset, era.value, options.value.personnelInvolvement)
  }

  function setCity(id: string) {
    teamLocationName.value = getCity(id).name
    abbreviation.value = cityAbbreviation(getCity(id))
    cityId.value = id
  }

  function setDifficulty(d: Exclude<Difficulty, 'custom'>) {
    difficulty.value = d
    options.value = buildOptions(d, era.value, options.value.personnelInvolvement)
  }

  function setTeamCount(n: number) {
    teamCount.value = Math.min(Math.max(Math.round(n), era.value.teams.min), maxTeams(era.value))
  }

  type SimpleOptionKey = Exclude<keyof GameOptions, 'difficulty' | 'personnelInvolvement' | 'finances'>

  /** Changing a difficulty-driven option makes the game Custom. */
  function setOption<K extends SimpleOptionKey>(key: K, value: GameOptions[K]) {
    difficulty.value = 'custom'
    options.value = { ...options.value, [key]: value, difficulty: 'custom' }
  }

  function setFinance<K extends keyof GameOptions['finances']>(key: K, value: GameOptions['finances'][K]) {
    difficulty.value = 'custom'
    options.value = { ...options.value, difficulty: 'custom', finances: { ...options.value.finances, [key]: value } }
  }

  /** Not a difficulty setting, so the preset is kept. */
  function setInvolvement(window: keyof GameOptions['personnelInvolvement'], value: PersonnelInvolvement) {
    options.value = { ...options.value, personnelInvolvement: { ...options.value.personnelInvolvement, [window]: value } }
  }

  function reset() {
    startYear.value = DEFAULT_YEAR
    cityId.value = null
    teamLocationName.value = ''
    mascotName.value = ''
    abbreviation.value = ''
    leagueName.value = getEra(DEFAULT_YEAR).leagueName
    teamCount.value = getEra(DEFAULT_YEAR).teams.default
    difficulty.value = 'normal'
    options.value = buildOptions('normal', getEra(DEFAULT_YEAR), DEFAULT_INVOLVEMENT)
  }

  function toConfig(): NewGameConfig | null {
    if (!cityId.value || !teamLocationName.value.trim() || !leagueName.value.trim()) return null
    return {
      startYear: startYear.value,
      cityId: cityId.value,
      teamLocationName: teamLocationName.value.trim(),
      mascotName: mascotName.value.trim(),
      abbreviation: abbreviation.value,
      leagueName: leagueName.value.trim(),
      teamCount: teamCount.value,
      options: options.value,
    }
  }

  return {
    startYear, cityId, teamLocationName, leagueName, teamCount, mascotName, abbreviation, difficulty, options, era,
    setYear, setCity, setDifficulty, setTeamCount, setOption, setFinance, setInvolvement, reset, toConfig,
  }
})
