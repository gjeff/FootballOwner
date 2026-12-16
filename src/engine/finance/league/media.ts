import { MEDIA_CATEGORIES } from '@/data/finance'
import type { GameState } from '@/types/game'
import type { MediaCategory } from '@/types/finance'
import type { LeagueFinances, LeagueMediaAgreement, LeagueMediaOpportunity, LeagueMediaProposal } from '@/types/league'
import { hasInnovation } from '../../events/innovations'
import type { Rng } from '../../util/rng'
import { ruleAdjustments } from '../../rules/effects'
import { nationalAudience, nominal, spendingFactor } from '../economy'
import { leaguePopularity, sportPopularity } from '../../world/popularity'

/**
 * Commercial appeal from League Popularity (league fans among football fans) and Sport
 * Popularity (football fans in the population). Additive, so a start-up league isn't crushed.
 */
export const leagueAppeal = (s: Pick<GameState, 'world'>) => 0.85 + 0.4 * leaguePopularity(s.world) + 0.35 * sportPopularity(s.world)

export const leagueAgreementEnds = (a: LeagueMediaAgreement) => a.startYear + a.duration - 1

export const activeLeagueAgreements = (lf: LeagueFinances, year: number) =>
  lf.media.agreements.filter((a) => a.startYear <= year && leagueAgreementEnds(a) >= year)

/** Media types franchises may not sign new local deals for this year. */
export function exclusiveCategories(lf: LeagueFinances | null, year: number): Set<MediaCategory> {
  if (!lf) return new Set()
  return new Set(activeLeagueAgreements(lf, year).filter((a) => a.exclusive).map((a) => a.category))
}

/** Media that show the game, so commercial breaks add to what they pay. */
export const TELEVISED: ReadonlySet<MediaCategory> = new Set(['television', 'cable', 'streaming'])

/** A typical league deal's annual value for a media type: the nation's football fans, their spending power, the league's size and appeal. */
export function typicalLeagueAmount(s: GameState, category: MediaCategory): number {
  const def = MEDIA_CATEGORIES.find((c) => c.id === category)
  if (!def?.league) return 0
  return nominal(s, s.clock.leagueYear, def.league.typicalPerTeam * nationalAudience(s), spendingFactor(s, 100)) * s.franchises.length * leagueAppeal(s) * (TELEVISED.has(category) ? ruleAdjustments(s).tvValue : 1)
}

/** Proposal shapes: exclusive and richer, or open and smaller (keeps local deals available). */
export const EXCLUSIVE_PREMIUM = 1.3
export const OPEN_DISCOUNT = 0.8

/**
 * STUB proposal values: scale with the nation's football fans and their spending power, the
 * league's appeal and the number of franchises. Two shapes, so there's a real choice: exclusive and richer, or open and smaller,
 * which keeps local deals available to the franchises.
 */
function makeProposals(s: GameState, lf: LeagueFinances, category: MediaCategory, rng: Rng, idBase: string): LeagueMediaProposal[] {
  const def = MEDIA_CATEGORIES.find((c) => c.id === category)
  if (!def?.league) return []
  const typical = typicalLeagueAmount(s, category)
  const vary = () => (0.85 + rng.next() * 0.3) * typical
  const round = (v: number) => Math.round(v / 10) * 10
  const networks = [...def.league.networks]
  const network = () => {
    const n = rng.pick(networks)
    networks.splice(networks.indexOf(n), 1)
    return n
  }

  const proposals: LeagueMediaProposal[] = [
    { id: `${idBase}-a`, organization: network(), exclusive: true, popularity: 'high', annualAmount: round(vary() * EXCLUSIVE_PREMIUM), duration: rng.int(4, 6) },
  ]
  if (networks.length) {
    proposals.push({ id: `${idBase}-b`, organization: network(), exclusive: false, popularity: 'moderate', annualAmount: round(vary() * OPEN_DISCOUNT), duration: rng.int(2, 4) })
  }
  return proposals
}

/** New proposals for media types that exist, have no active league deal and aren't already on offer. */
export function generateLeagueOpportunities(s: GameState, lf: LeagueFinances, rng: Rng): LeagueMediaOpportunity[] {
  const active = new Set(activeLeagueAgreements(lf, s.clock.leagueYear).map((a) => a.category))
  const pending = new Set(lf.media.opportunities.map((o) => o.category))
  const out: LeagueMediaOpportunity[] = []
  for (const def of MEDIA_CATEGORIES) {
    if (!def.league || !hasInnovation(s, def.innovation) || active.has(def.id) || pending.has(def.id)) continue
    if (rng.next() >= def.league.offerChance) continue
    const id = `league-media-${s.clock.leagueYear}-${def.id}`
    const proposals = makeProposals(s, lf, def.id, rng, id)
    if (proposals.length) out.push({ id, category: def.id, year: s.clock.leagueYear, headline: def.league.headline, blurb: def.league.blurb, proposals })
  }
  return out
}

/** Accept a proposal, or decline the opportunity with proposalId null. */
export function respondLeague(lf: LeagueFinances, year: number, opportunityId: string, proposalId: string | null): LeagueFinances {
  const opp = lf.media.opportunities.find((o) => o.id === opportunityId)
  if (!opp) return lf
  const opportunities = lf.media.opportunities.filter((o) => o.id !== opportunityId)
  const p = proposalId ? opp.proposals.find((x) => x.id === proposalId) : undefined
  const agreements = p
    ? [...lf.media.agreements, { id: p.id, category: opp.category, organization: p.organization, startYear: year, duration: p.duration, annualAmount: p.annualAmount, exclusive: p.exclusive, popularity: p.popularity }]
    : lf.media.agreements
  return { ...lf, media: { agreements, opportunities } }
}
