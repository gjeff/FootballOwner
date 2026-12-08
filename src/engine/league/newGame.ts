import { getCity } from '@/data/cities'
import { getEra } from '@/data/eras'
import { SAVE_VERSION, type Alignment, type Franchise, type GameState } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { startLeagueYear } from '../phases/advance'
import { foundingFans } from '../world/demographics'
import { foundWorld } from '../world/yearStart'
import { createRng } from '../util/rng'
import { aiTeamSettings, baselineFranchiseControls, baselineLeagueControls, baselineTeamSettings } from './defaults'
import { pickMascots, stadiumName } from './teamNames'

// Avoids crypto.randomUUID(), which older mobile WebViews may lack.
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** The initial structure (DIVISION_STRUCTURE = Single League): one unnamed group. */
const singleLeague = (teamIds: string[]): Alignment => ({
  conferences: [{ id: 'c1', name: '', divisions: [{ id: 'd1', name: '', teamIds }] }],
})

export function createNewGame(config: NewGameConfig, seed: number = Date.now()): GameState {
  const era = getEra(config.startYear)
  const rng = createRng(seed >>> 0)

  // AI teams are the era's highest-priority cities the player didn't take.
  const aiCityIds = era.cityIds.filter((id) => id !== config.cityId).slice(0, config.teamCount - 1)
  const cityIds = [...aiCityIds, config.cityId]

  const userMascot = config.mascotName?.trim() ?? ''
  const mascots = pickMascots(cityIds.length, userMascot ? [userMascot] : [], rng)
  const baseline = baselineTeamSettings()

  // Ids never mean anything: a city can host several franchises, and franchises move. They
  // share one counter, so an id is never reused, even after a franchise folds.
  let nextEntityId = 1
  const franchises: Franchise[] = cityIds.map((cityId, i) => {
    const isUser = cityId === config.cityId
    const name = isUser ? config.teamLocationName : getCity(cityId).name
    const mascot = isUser && userMascot ? userMascot : (mascots[i] ?? '')
    return {
      id: `t${nextEntityId++}`,
      cityId,
      name,
      mascot,
      stadiumName: stadiumName({ name, mascot }, false, rng),
      foundedYear: config.startYear,
      foldedYear: null,
      staff: { gm: null, hc: null, oc: null, dc: null },
      // The player starts on the league baseline; AI owners vary around it.
      settings: isUser ? baselineTeamSettings() : aiTeamSettings(baseline, rng),
      controls: baselineFranchiseControls(),
      fans: foundingFans(config.startYear),
    }
  })

  const { economy, world, worldEvents } = foundWorld(config.startYear, config.options.events, franchises, rng)

  const state: GameState = {
    version: SAVE_VERSION,
    id: newId(),
    createdAt: new Date().toISOString(),
    rngState: rng.state(),
    nextEntityId,
    // Placeholder clock and calendar; startLeagueYear sets both.
    clock: { leagueYear: config.startYear, date: '', phase: 'StartOfLeagueYear', gameWeek: null },
    yearPlan: null,
    options: config.options,
    league: {
      id: newId(),
      name: config.leagueName,
      foundedYear: config.startYear,
      alignment: singleLeague(franchises.map((f) => f.id)),
    },
    leagueControls: baselineLeagueControls(),
    franchises,
    userFranchiseId: franchises.at(-1)!.id,
    rules: { enacted: {}, pending: [], proposals: [], history: [], cooldowns: {} },
    references: null,
    decisions: [],
    economy,
    world,
    worldEvents,
    results: [],
    champions: [],
    gameOver: null,
  }

  return startLeagueYear(state, config.startYear)
}
