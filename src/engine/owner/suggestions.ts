import { SUGGESTION_TRIGGERS as T, SUGGESTIONS } from '@/data/suggestions'
import type { NewsItem } from '@/types/events'
import type { GameState } from '@/types/game'
import { phaseKey } from '../events/engine'
import { leagueAveragePolicies } from '../finance/policies'
import { averageHappiness } from '../labor/happiness'
import { leagueAverageSettings } from '../league/teamSettings'
import { createRng } from '../util/rng'

// Franchise Management Suggestions (Owner Interaction §8): one to three a year, from the owner's
// GM and head coach, the fans and the players, triggered by the franchise's own records,
// finances and players' happiness, with randomness and cooldowns. Each is a news story that
// links to the screen where the owner can act; ignoring it costs nothing. Advice is an opinion:
// the speaker may be wrong or self-serving.

interface Suggestion {
  id: string
  /** Who speaks, given the state; null when there's no one in that role. */
  speaker: (s: GameState) => string | null
  /** 0 when it doesn't apply; larger when it applies more strongly. */
  strength: (s: GameState) => number
  headline: (speaker: string) => string
  description: (speaker: string) => string
  link: { route: string; label: string }
}

const mine = (s: GameState) => s.franchises.find((f) => f.id === s.userFranchiseId)
const lastRecord = (s: GameState) => {
  const r = mine(s)?.seasons.at(-1)
  return r ? (r.wins + r.ties / 2) / Math.max(1, r.wins + r.losses + r.ties) : null
}
const settings = (s: GameState) => mine(s)?.settings
const policies = (s: GameState) => s.finances[s.userFranchiseId]?.policies
const name = (p: { firstName: string; lastName: string } | undefined) => (p ? `${p.firstName} ${p.lastName}` : null)
const headCoach = (s: GameState) => name(s.coaches.find((c) => c.teamId === s.userFranchiseId && c.role === 'HC'))
const generalManager = (s: GameState) => name(s.gms.find((g) => g.teamId === s.userFranchiseId))
const gap = (a: number, b: number, needed: number) => Math.max(0, a - b - needed + 1)
const losing = (s: GameState, below: number) => {
  const r = lastRecord(s)
  return r !== null && r < below
}
const teamHappiness = (s: GameState) => averageHappiness(s.players, s.userFranchiseId)

const TEAM_SETTINGS = { route: 'team-settings', label: 'Team Settings' }
const FINANCES = { route: 'franchise-finances', label: 'Franchise Finances' }

export const SUGGESTION_LIST: Suggestion[] = [
  {
    id: 'scoutingResources',
    speaker: generalManager,
    strength: (s) => (losing(s, T.poorRecord) ? gap(leagueAverageSettings(s).scoutingBudget, settings(s)!.scoutingBudget, T.budgetGap) : 0),
    headline: (who) => `${who} Asks for More Scouting`,
    description: (who) =>
      `General manager ${who} says the club is spending less on scouting than its rivals and is missing good players because of it.`,
    link: TEAM_SETTINGS,
  },
  {
    id: 'coachingSupport',
    speaker: headCoach,
    strength: (s) => (losing(s, T.poorRecord) ? gap(leagueAverageSettings(s).coachingSupportBudget, settings(s)!.coachingSupportBudget, T.budgetGap) : 0),
    headline: (who) => `${who} Wants More Coaching Support`,
    description: (who) => `Head coach ${who} says other clubs give their coaches more help and that it shows on the field.`,
    link: TEAM_SETTINGS,
  },
  {
    id: 'rosterPriorities',
    speaker: generalManager,
    strength: (s) => (losing(s, T.badRecord) ? gap(Math.abs(settings(s)!.allocation.offense - leagueAverageSettings(s).allocation.offense), 0, T.allocationGap) : 0),
    headline: (who) => `${who} Questions the Club’s Priorities`,
    description: (who) => `General manager ${who} thinks the club leans too heavily one way between offense and defense and would like a more balanced approach.`,
    link: TEAM_SETTINGS,
  },
  {
    id: 'lowerPrices',
    speaker: () => 'Fans',
    strength: (s) => {
      const h = s.finances[s.userFranchiseId]?.history ?? []
      const [a, b] = h.slice(-2)
      const falling = a && b && b.revenue.tickets < a.revenue.tickets
      return falling ? gap(policies(s)!.ticketPricing, leagueAveragePolicies(s).ticketPricing, T.policyGap) : 0
    },
    headline: () => 'Fans Complain About Ticket Prices',
    description: () => 'With crowds thinning, fans say the club charges more than its rivals for a seat.',
    link: FINANCES,
  },
  {
    id: 'facilities',
    speaker: () => 'Players',
    strength: (s) =>
      teamHappiness(s) < T.unhappyPlayers ? gap(leagueAveragePolicies(s).stadiumFacilities, policies(s)!.stadiumFacilities, T.policyGap) : 0,
    headline: () => 'Players Grumble About the Facilities',
    description: () => 'Players say the club’s grounds and dressing rooms lag behind those of other teams.',
    link: FINANCES,
  },
  {
    id: 'payPlayers',
    speaker: () => 'Players',
    strength: (s) =>
      teamHappiness(s) < T.veryUnhappyPlayers ? gap(leagueAveragePolicies(s).playerCompensation, policies(s)!.playerCompensation, T.policyGap) : 0,
    headline: () => 'Players Say the Club Pays Too Little',
    description: () => 'Several players complain that the club pays less than its rivals for the same work.',
    link: FINANCES,
  },
]

/** Suggestions that apply now and aren't cooling down, with how strongly each applies. */
export function applicableSuggestions(s: GameState) {
  if (!mine(s) || !s.finances[s.userFranchiseId]) return []
  return SUGGESTION_LIST.map((g) => ({ g, speaker: g.speaker(s), strength: g.strength(s) })).filter(
    (x) => x.speaker && x.strength > 0 && (s.events.suggestionCooldowns[x.g.id] ?? 0) <= s.clock.leagueYear,
  )
}

/** Share of the League Year this phase covers, from the calendar. */
function phaseShare(s: GameState): number {
  const phases = s.yearPlan?.phases
  const p = phases?.[s.clock.phase]
  if (!phases || !p || p.skipped) return 0
  const later = Object.values(phases).filter((x) => !x.skipped && x.start > p.start).map((x) => Date.parse(x.start))
  const end = later.length ? Math.min(...later) : Date.parse(p.start) + 86_400_000
  return Math.max(0, (end - Date.parse(p.start)) / 86_400_000) / 365
}

/** After each phase: maybe one suggestion, so about SUGGESTIONS.perYear arrive through the year. */
export function offerSuggestions(s: GameState): GameState {
  const rng = createRng(s.rngState)
  if (!(rng.next() < SUGGESTIONS.perYear * phaseShare(s))) return { ...s, rngState: rng.state() }
  const options = applicableSuggestions(s)
  const total = options.reduce((t, x) => t + x.strength, 0)
  if (!total) return { ...s, rngState: rng.state() }
  let pick = rng.next() * total
  const chosen = options.find((x) => (pick -= x.strength) < 0) ?? options.at(-1)!
  const item: NewsItem = {
    id: `news-suggestion-${s.clock.leagueYear}-${chosen.g.id}`,
    headline: chosen.g.headline(chosen.speaker!),
    description: chosen.g.description(chosen.speaker!),
    consequence: `You can review it on ${chosen.g.link.label}, or leave things as they are.`,
    category: 'franchise',
    year: s.clock.leagueYear,
    phase: s.clock.phase,
    date: s.clock.date,
    display: 'normal',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    teamId: s.userFranchiseId,
    relevance: 70,
    link: chosen.g.link,
  }
  return {
    ...s,
    rngState: rng.state(),
    events: {
      ...s.events,
      news: [item, ...s.events.news],
      suggestionCooldowns: { ...s.events.suggestionCooldowns, [chosen.g.id]: s.clock.leagueYear + SUGGESTIONS.cooldownYears },
    },
  }
}
