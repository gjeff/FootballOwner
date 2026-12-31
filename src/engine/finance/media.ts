import { getCity } from '@/data/cities'
import { MEDIA_CATEGORIES, type MediaCategoryDef } from '@/data/finance'
import { MEDIA_EXPOSURE } from '@/data/popularity'
import type { GameState } from '@/types/game'
import type { FranchiseFinances, MediaAgreement, MediaOffer, MediaOpportunity } from '@/types/finance'
import { hasInnovation } from '../events/innovations'
import type { Rng } from '../util/rng'
import { ruleAdjustments } from '../rules/effects'
import { localAudience, nominal } from './economy'
import { exclusiveCategories, TELEVISED } from './league/media'

export const agreementEnds = (a: MediaAgreement) => a.startYear + a.duration - 1

export const activeAgreements = (fin: FranchiseFinances, year: number) =>
  fin.media.agreements.filter((a) => a.startYear <= year && agreementEnds(a) >= year)

export const getMediaCategory = (id: string) => MEDIA_CATEGORIES.find((c) => c.id === id)

/** A typical local deal's annual value: more where there are more football fans, and more where they have money to spend. */
export function typicalLocalAmount(s: GameState, teamId: string, def: MediaCategoryDef): number {
  const team = s.franchises.find((t) => t.id === teamId)
  return team ? typicalLocalAmountIn(s, team.cityId, def) : 0
}

/** The same for any city, whether or not a club plays there. */
export function typicalLocalAmountIn(s: GameState, cityId: string, def: MediaCategoryDef): number {
  const audience = localAudience(s, cityId)
  // Commercial breaks make televised football worth more; a home blackout makes local television worth less.
  const rules = ruleAdjustments(s)
  const value = (TELEVISED.has(def.id) ? rules.tvValue : 1) * (def.id === 'television' || def.id === 'cable' ? rules.localTvValue : 1)
  return nominal(s, s.clock.leagueYear, def.typicalAmount * audience.thousands, audience.valueFactor) * value
}

function makeOffers(s: GameState, teamId: string, def: MediaCategoryDef, rng: Rng, idBase: string): MediaOffer[] {
  const team = s.franchises.find((t) => t.id === teamId)
  const city = team ? getCity(team.cityId).name : ''
  const outlets = [...def.outlets]
  const outlet = () => {
    const name = rng.pick(outlets)
    outlets.splice(outlets.indexOf(name), 1)
    return `${city} ${name}`
  }
  const typical = typicalLocalAmount(s, teamId, def)
  const vary = () => (0.8 + rng.next() * 0.4) * typical
  const round = (v: number) => Math.round(v / 5) * 5

  // Two shapes of deal, so there is a real choice: wider reach and more exposure on a short
  // term, or more money (or less cost) locally on a longer term.
  const offers: MediaOffer[] = [
    {
      id: `${idBase}-a`, organization: outlet(), reach: 'regional', popularity: 'high',
      annualAmount: round(typical < 0 ? vary() * 1.2 : vary() * 0.8), duration: rng.int(2, 3),
    },
  ]
  if (outlets.length && rng.next() < 0.8) {
    offers.push({
      id: `${idBase}-b`, organization: outlet(), reach: 'local', popularity: 'moderate',
      annualAmount: round(typical < 0 ? 0 : vary() * 1.15), duration: rng.int(4, 5),
    })
  }
  return offers
}

/**
 * New opportunities for categories that are available, idle, not already on offer and not
 * locked up by an exclusive league deal.
 */
export function generateOpportunities(s: GameState, teamId: string, fin: FranchiseFinances, rng: Rng): MediaOpportunity[] {
  const active = new Set(activeAgreements(fin, s.clock.leagueYear).map((a) => a.category))
  const pending = new Set(fin.media.opportunities.map((o) => o.category))
  const exclusive = exclusiveCategories(s.leagueFinances, s.clock.leagueYear)
  const created: MediaOpportunity[] = []
  for (const def of MEDIA_CATEGORIES) {
    if (!hasInnovation(s, def.innovation) || active.has(def.id) || pending.has(def.id) || exclusive.has(def.id)) continue
    if (rng.next() >= def.offerChance) continue
    const id = `media-${teamId}-${s.clock.leagueYear}-${def.id}`
    created.push({ id, category: def.id, year: s.clock.leagueYear, headline: def.headline, blurb: def.blurb, offers: makeOffers(s, teamId, def, rng, id) })
  }
  return created
}

/** Accept one offer (or decline them all with offerId null). Returns the updated finances. */
export function respond(fin: FranchiseFinances, year: number, opportunityId: string, offerId: string | null): FranchiseFinances {
  const opp = fin.media.opportunities.find((o) => o.id === opportunityId)
  if (!opp) return fin
  const opportunities = fin.media.opportunities.filter((o) => o.id !== opportunityId)
  const offer = offerId ? opp.offers.find((o) => o.id === offerId) : undefined
  const agreements = offer
    ? [
        ...fin.media.agreements,
        {
          id: offer.id, category: opp.category, organization: offer.organization, startYear: year,
          duration: offer.duration, annualAmount: offer.annualAmount, reach: offer.reach, popularity: offer.popularity,
        },
      ]
    : fin.media.agreements
  return { ...fin, media: { agreements, opportunities } }
}

/** How an AI owner values an offer: money over its term plus exposure, weighted by temperament. */
export function scoreOffer(o: MediaOffer, popularityWeight: number, typicalRevenue: number): number {
  const money = (o.annualAmount * o.duration) / Math.max(Math.abs(typicalRevenue), 1)
  return money + popularityWeight * MEDIA_EXPOSURE[o.popularity] * o.duration * 2
}
