import { defineStore } from 'pinia'
import { cityAbbreviation } from '@/engine/league/teamNames'
import { computed, ref, shallowRef, watch } from 'vue'
import { getEra, maxTeams } from '@/data/eras'
import { getCity } from '@/data/cities'
import { buildOptions, DEFAULT_INVOLVEMENT } from '@/engine/league/difficulty'
import type { Difficulty, GameOptions, PersonnelInvolvement } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { TEAM_COLORS } from '@/data/teamNames'
import { prepareExistingLeague, type PreparedLeague } from '@/engine/league/existingLeague'
import { createNewGame } from '@/engine/league/newGame'
import { canFoundIn } from '@/engine/league/franchiseCities'
import { baseGameDemand } from '@/engine/finance/estimators'
import { foundingOptions, type VenueOption } from '@/engine/stadium/stadium'
import { teamColorsOf } from '@/engine/league/teamNames'
import type { GameState, RuleId, RuleValue } from '@/types/game'

const randomColors = () => ({ ...TEAM_COLORS[Math.floor(Math.random() * TEAM_COLORS.length)]! })

const DEFAULT_YEAR = 1890

export const useNewGameStore = defineStore('newGame', () => {
  const startYear = ref(DEFAULT_YEAR)
  const cityId = ref<string | null>(null)
  const teamLocationName = ref('')
  const mascotName = ref('')
  const abbreviation = ref('')
  /** Team colors (Jeff, Dec 14): main and accent. Start from one of the standard pairs. */
  const colors = ref(randomColors())
  const leagueName = ref(getEra(DEFAULT_YEAR).leagueName)
  const teamCount = ref(getEra(DEFAULT_YEAR).teams.default)
  const difficulty = ref<Difficulty>('normal')
  const options = ref<GameOptions>(buildOptions('normal', getEra(DEFAULT_YEAR)))

  const era = computed(() => getEra(startYear.value))

  // ---- League type, stadium and the existing league to pick from (Jeff, Dec 14) ----

  /** Start a new league or continue the era's existing one. No default: the player has to choose (Jeff, Dec 15). */
  const leagueType = ref<'new' | 'existing' | null>(null)
  /** One seed for the whole setup, so what the player is shown is what he gets. */
  const seed = ref(Date.now() >>> 0)
  /** Founding venue choice (Start New League). */
  const stadiumOption = ref<string>('local')
  /** An existing league, generated and played for a season (Continue an Existing League). Not saved. */
  const prepared = shallowRef<PreparedLeague | null>(null)
  let preparedKey = ''
  /** The franchise he takes over in an existing league. */
  const teamId = ref<string | null>(null)
  const working = ref(false)
  /** Standardized City Populations (Jeff, Dec 14): off by default; kept through difficulty changes. */
  const standardCities = ref(false)
  // Turned off again: a city the era has no data for can't be used any more.
  watch(standardCities, (on) => {
    if (cityId.value && !canFoundIn(startYear.value, cityId.value, on)) {
      cityId.value = null
      teamLocationName.value = ''
      abbreviation.value = ''
    }
  })
  /** A new league's own starting rules, where they differ from the era's (Jeff, Dec 14). */
  const startingRules = ref<Record<RuleId, RuleValue>>({})

  const existing = computed(() => leagueType.value === 'existing')

  function setStartingRule(id: RuleId, value: RuleValue) {
    startingRules.value = { ...startingRules.value, [id]: value }
  }
  function resetStartingRule(id: RuleId) {
    const { [id]: _gone, ...rest } = startingRules.value
    startingRules.value = rest
  }

  function setLeagueType(type: 'new' | 'existing') {
    leagueType.value = type
    teamId.value = null
  }

  /** What generating the league depends on: changing any of it means generating again. */
  const leagueKey = () => JSON.stringify([startYear.value, teamCount.value, leagueName.value, options.value, standardCities.value, seed.value])

  const paint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))

  /** Generate the existing league and play its prior season (a few seconds to a minute). */
  async function prepare() {
    const key = leagueKey()
    if (prepared.value && key === preparedKey) return
    working.value = true
    try {
      await paint()
      prepared.value = prepareExistingLeague(
        { startYear: startYear.value, teamLocationName: '', leagueName: leagueName.value.trim(), teamCount: teamCount.value, options: { ...options.value, standardCities: standardCities.value }, leagueType: 'existing' },
        seed.value,
      )
      preparedKey = key
      teamId.value = null
    } finally {
      working.value = false
    }
  }

  /** Pick a franchise of the prepared league; its own name, mascot, code and colors fill in. */
  function pickTeam(id: string) {
    const f = prepared.value?.state.franchises.find((x) => x.id === id)
    if (!f) return
    teamId.value = id
    cityId.value = f.cityId
    teamLocationName.value = f.name
    mascotName.value = f.mascot
    abbreviation.value = f.abbreviation
    colors.value = { ...teamColorsOf(f) }
  }

  /** The founding venue options for a new league's franchise, from a preview of the league. */
  const venueOptions = shallowRef<VenueOption[]>([])
  let venueKey = ''
  async function loadVenueOptions() {
    const config = toConfig()
    if (!config) return
    const key = JSON.stringify([leagueKey(), config.cityId, config.teamLocationName, config.mascotName])
    if (key === venueKey && venueOptions.value.length) return
    venueOptions.value = []
    working.value = true
    try {
      await paint()
      const preview: GameState = createNewGame(config, seed.value)
      const team = preview.franchises.find((f) => f.id === preview.userFranchiseId)!
      venueOptions.value = foundingOptions(preview, team, preview.clock.leagueYear, baseGameDemand(preview, team))
      venueKey = key
      if (!venueOptions.value.some((o) => o.id === stadiumOption.value)) stadiumOption.value = venueOptions.value[0]?.id ?? 'local'
    } finally {
      working.value = false
    }
  }

  /** The prepared league's franchise he picked, its stadium included. */
  const pickedState = computed(() => (prepared.value && teamId.value ? prepared.value.state : null))

  function setYear(year: number) {
    startYear.value = year
    leagueName.value = era.value.leagueName
    teamCount.value = era.value.teams.default
    cityId.value = null // the city pool depends on the era
    leagueType.value = null
    teamId.value = null
    startingRules.value = {} // each era has its own rulebook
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
    colors.value = randomColors()
    leagueType.value = null
    seed.value = Date.now() >>> 0
    stadiumOption.value = 'local'
    standardCities.value = false
    startingRules.value = {}
    prepared.value = null
    preparedKey = ''
    teamId.value = null
    venueOptions.value = []
    venueKey = ''
    leagueName.value = getEra(DEFAULT_YEAR).leagueName
    teamCount.value = getEra(DEFAULT_YEAR).teams.default
    difficulty.value = 'normal'
    options.value = buildOptions('normal', getEra(DEFAULT_YEAR), DEFAULT_INVOLVEMENT)
  }

  function toConfig(): NewGameConfig | null {
    if (!leagueType.value || !cityId.value || !teamLocationName.value.trim() || !leagueName.value.trim()) return null
    return {
      leagueType: leagueType.value,
      startYear: startYear.value,
      cityId: cityId.value,
      teamLocationName: teamLocationName.value.trim(),
      mascotName: mascotName.value.trim(),
      abbreviation: abbreviation.value,
      colors: { ...colors.value },
      leagueName: leagueName.value.trim(),
      teamCount: teamCount.value,
      options: { ...options.value, stadiumOption: stadiumOption.value, standardCities: standardCities.value },
      ...(leagueType.value === 'new' && Object.keys(startingRules.value).length ? { startingRules: { ...startingRules.value } } : {}),
    }
  }

  return {
    startYear, cityId, teamLocationName, leagueName, teamCount, mascotName, abbreviation, colors, difficulty, options, era,
    leagueType, existing, seed, stadiumOption, prepared, teamId, working, venueOptions, pickedState,
    setYear, setCity, setDifficulty, setTeamCount, setOption, setFinance, setInvolvement, reset, toConfig,
    setLeagueType, prepare, pickTeam, loadVenueOptions, standardCities, startingRules, setStartingRule, resetStartingRule,
  }
})
