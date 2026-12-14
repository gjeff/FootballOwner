import { getCity } from '@/data/cities'
import { getEra } from '@/data/eras'
import { SAVE_VERSION, type Franchise, type GameState } from '@/types/game'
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
import { emptyAcquisition } from '../acquisition/contracts'
import { markFirstDraftClass, seedTakeoverContracts } from '../acquisition/takeover'
import { aiHire } from '../staff/hiring'
import type { TalentState } from '@/types/talent'
import { createRng } from '../util/rng'
import { aiTeamSettings, baselineTeamSettings } from './defaults'
import { cityAbbreviation, cleanAbbreviation, isValidAbbreviation, pickMascots, uniqueAbbreviation } from './teamNames'
import { initialRules, optionRule, startingGateEvents } from '../rules/rules'
import { franchiseCities } from './franchiseCities'
import { generateAlignment } from './alignment'
import { takeoverFans } from '../world/takeover'
import { demographicsRecord } from '../world/demographics'
import { seedCareers, seedFame, seedVeteranScouting } from './universe/takeover'

// Avoids crypto.randomUUID(), which older mobile WebViews may lack.
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export function createNewGame(config: NewGameConfig, seed: number = Date.now()): GameState {
  const era = getEra(config.startYear)
  const rng = createRng(seed >>> 0)
  const rules = initialRules(config.startYear)

  // AI teams are the era's highest-priority cities the player didn't take; a takeover league
  // starts from its established franchises (franchiseCities). The owner's franchise is last.
  const { cityIds, userIndex } = franchiseCities(era, config.cityId, config.teamCount)

  const userMascot = config.mascotName?.trim() ?? ''
  const mascots = pickMascots(cityIds.length, userMascot ? [userMascot] : [], rng)
  const baseline = baselineTeamSettings(config.startYear)

  // Ids never mean anything: a city can host several franchises, and franchises move. They
  // share one counter, so an id is never reused, even after a franchise folds.
  // The owner's abbreviation is claimed first; AI teams take their city's code, made unique.
  const userAbbr = cleanAbbreviation(config.abbreviation ?? '')
  const taken: string[] = [isValidAbbreviation(userAbbr) ? userAbbr : cityAbbreviation(getCity(config.cityId))]

  let nextEntityId = 1
  let franchises: Franchise[] = cityIds.map((cityId, i) => {
    const isUser = i === userIndex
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
      // An established league's franchises are older than the game (display only).
      ...(era.takeover ? { establishedYear: rng.int(...era.takeover.establishedYears) } : {}),
      foldedYear: null,
      // The player starts on the league baseline; AI owners vary around it.
      settings: isUser ? baselineTeamSettings(config.startYear) : aiTeamSettings(baseline, rng),
      seasons: [],
      fans: foundingFans(config.startYear),
    }
  })

  const founded = foundWorld(config.startYear, config.options.events, franchises, rng)
  const { economy, worldEvents } = founded
  let world = founded.world
  if (era.takeover) {
    // An established league's fans (Into the Future §5), recorded as the founding year's demographics.
    franchises = takeoverFans(world, franchises)
    world = { ...world, history: [demographicsRecord(world, franchises)] }
  }
  // A league that starts with conferences or divisions gets a generated geographic alignment.
  const structure = optionRule({ rules }, 'DIVISION_STRUCTURE', 'Single League')
  const alignment = generateAlignment(franchises, structure)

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
      alignment,
      universe: era.universe,
    },
    franchises,
    foldedFranchises: [],
    userFranchiseId: franchises.at(-1)!.id,
    rules,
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
    acquisition: emptyAcquisition(config.startYear),
    results: [],
    champions: [],
    season: null,
    lastSeason: null,
    stats: { players: {}, league: [] },
    gameOver: null,
  }

  // Founding order: what already exists by the start year (events, then the technology they
  // imply), the talent pool, then the people who make up the league and its founding rosters.
  let withEvents = foundEvents(state)
  // Any start after 1890 begins with its rulebook's discoveries already made (1920, 1966, 1983 or 2026).
  withEvents = completeStartingGates(withEvents)
  const withTalent = foundTalent({ ...withEvents, technology: initTechnology(withEvents) })
  let people = replenishUniverse(withTalent, { founding: true })
  // An established league's people already have careers (Into the Future §8), its franchises
  // their staff (the owner inherits his: General Management & Coaching, Jeff Dec 13) and their
  // rosters and contracts (Player Acquisition §9). A brand-new league starts with no rosters and
  // open jobs: AI franchises hire at the first Start of League Year, the owner from his own
  // shortlists, then every roster is built in Free Agency.
  if (era.takeover) people = markFirstDraftClass(seedTakeoverContracts(seedFame(seedCareers(aiHire(assignFoundingTeams(people), { includeUser: true })))))
  const started = startLeagueYear(people, config.startYear)
  return era.takeover ? seedVeteranScouting(started) : started
}

/**
 * A later start's rulebook was reached before the game began, so the discoveries it relies on
 * have already happened: no news, no history entries, nothing left scheduled or pending for them.
 * Nothing to do for an 1890 start, whose rulebook is the catalog's initial one.
 */
function completeStartingGates(s: GameState): GameState {
  const year = s.clock.leagueYear - 1
  const ids = startingGateEvents(s.rules.enacted).filter((id) => !s.events.completed[id])
  if (!ids.length) return s
  const completed = { ...s.events.completed }
  const scheduledYears = { ...s.events.scheduledYears }
  for (const id of ids) {
    completed[id] = { occurrenceCount: 1, firstOccurrenceYear: year, lastOccurrenceYear: year }
    delete scheduledYears[id]
  }
  const done = new Set(ids)
  return { ...s, events: { ...s.events, completed, scheduledYears, pending: s.events.pending.filter((p) => !done.has(p.definitionId)) } }
}
