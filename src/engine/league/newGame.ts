import { getCity } from '@/data/cities'
import { getEra } from '@/data/eras'
import { SAVE_VERSION, type Alignment, type Franchise, type GameState } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { startLeagueYear } from '../phases/advance'
import { foundingFans } from '../world/demographics'
import { foundWorld } from '../world/yearStart'
import { emptyEvents, foundEvents } from '../events/engine'
import { initTechnology } from '../technology/yearStart'
import { foundTalent } from '../talent/background'
import { replenishUniverse } from './universe/replenish'
import { emptyScouting } from '../scouting/perception'
import { assignFoundingTeams } from './universe/founding'
import type { TalentState } from '@/types/talent'
import { createRng } from '../util/rng'
import { aiTeamSettings, baselineTeamSettings } from './defaults'
import { cityAbbreviation, cleanAbbreviation, isValidAbbreviation, pickMascots, uniqueAbbreviation } from './teamNames'
import { initialRules } from '../rules/rules'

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
  const baseline = baselineTeamSettings(config.startYear)

  // Ids never mean anything: a city can host several franchises, and franchises move. They
  // share one counter, so an id is never reused, even after a franchise folds.
  // The owner's abbreviation is claimed first; AI teams take their city's code, made unique.
  const userAbbr = cleanAbbreviation(config.abbreviation ?? '')
  const taken: string[] = [isValidAbbreviation(userAbbr) ? userAbbr : cityAbbreviation(getCity(config.cityId))]

  let nextEntityId = 1
  const franchises: Franchise[] = cityIds.map((cityId, i) => {
    const isUser = cityId === config.cityId
    const name = isUser ? config.teamLocationName : getCity(cityId).name
    const mascot = isUser && userMascot ? userMascot : (mascots[i] ?? '')
    const abbreviation = isUser ? taken[0]! : uniqueAbbreviation(getCity(cityId), mascot, taken)
    if (!isUser) taken.push(abbreviation)
    return {
      id: `t${nextEntityId++}`,
      cityId,
      name,
      mascot,
      abbreviation,
      foundedYear: config.startYear,
      foldedYear: null,
      // The player starts on the league baseline; AI owners vary around it.
      settings: isUser ? baselineTeamSettings(config.startYear) : aiTeamSettings(baseline, rng),
      seasons: [],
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
      universe: era.universe,
    },
    franchises,
    foldedFranchises: [],
    userFranchiseId: franchises.at(-1)!.id,
    rules: initialRules(),
    references: null,
    decisions: [],
    economy,
    world,
    worldEvents,
    events: emptyEvents(),
    // Set below, once the events say which innovations already exist.
    technology: initTechnology({ clock: { leagueYear: config.startYear } }),
    players: [],
    coaches: [],
    gms: [],
    retired: [],
    // Franchise and league finances are founded by the first Start of League Year.
    finances: {},
    leagueFinances: null,
    // Set by foundTalent below, once technology and the world exist.
    talent: null as unknown as TalentState,
    scouting: emptyScouting(),
    results: [],
    champions: [],
    season: null,
    lastSeason: null,
    stats: { players: {}, league: [] },
    gameOver: null,
  }

  // Founding order: what already exists by the start year (events, then the technology they
  // imply), the talent pool, then the people who make up the league and its founding rosters.
  const withEvents = foundEvents(state)
  const withTalent = foundTalent({ ...withEvents, technology: initTechnology(withEvents) })
  const founded = assignFoundingTeams(replenishUniverse(withTalent, { founding: true }))
  return startLeagueYear(founded, config.startYear)
}
