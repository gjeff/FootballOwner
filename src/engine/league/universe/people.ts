import { firstNamesFor, SURNAMES } from '@/data/names'
import { CHARACTER, FAME } from '@/data/popularity'
import { ABILITY, DEVELOPMENT, ENTRY_GAP_PER_YEAR, STAFF } from '@/data/talent'
import type { Coach, CoachRatings, Gm, GmRatings, Player, PlayerRatings, Position } from '@/types/people'
import { inverseNormal } from '../../util/normal'
import type { Rng } from '../../util/rng'
import { overallOf } from './ratings'

// Nudges ratings so a guard isn't a sprinter. Tweak freely. Applied around the player's
// overall ability, so a position's bias shapes his ratings without changing how good he is.
const POSITION_BIAS: Record<Position, Partial<Record<keyof PlayerRatings, number>>> = {
    QB: { awareness: 8, skill: 6, speed: -4 },
    HB: { speed: 10, strength: -2 },
    FB: { strength: 8, speed: -2, toughness: 4 },
    C: { strength: 8, speed: -8, awareness: 4 },
    G: { strength: 10, speed: -10 },
    T: { strength: 10, speed: -8 },
    E: { strength: 4, speed: 2 },
}

const RATING_KEYS = ['speed', 'strength', 'stamina', 'skill', 'awareness', 'toughness'] as const satisfies readonly (keyof PlayerRatings)[]

const clampRating = (v: number) => Math.round(Math.min(100, Math.max(1, v)))

const nameOf = (rng: Rng, year: number) => ({
    firstName: rng.pick(firstNamesFor(year)),
    lastName: rng.pickWeighted(SURNAMES),
})

/** Where a group of new players comes from: its size, the cohort it's drawn from, and how athletes develop. */
export interface Cohort {
    /** Players drawn from it together. More players means recruiting deeper (Talent Pool §10.3). */
    classSize: number
    /** Capable athletes in it (§8). */
    supply: number
    developmentEnvironment: number
}

/**
 * A new player's eventual ability (§9.3): his standing in his cohort, drawn from the part of
 * the bell curve the league recruits from, plus individual variation.
 */
export function drawPotential(cohort: Cohort, rng: Rng): number {
    const f = Math.min(0.5, cohort.classSize / Math.max(1, cohort.supply))
    const z = inverseNormal(1 - f * (1 - rng.next())) // uniform within the top f
    return ABILITY.reference + ABILITY.depthScale * (z - ABILITY.zReference) +
        ABILITY.devScale * (cohort.developmentEnvironment - 100) + rng.normal(0, ABILITY.individualSd)
}

/**
 * Ability at an age, from eventual ability: still growing before the Peak Development Age,
 * fading past the Decline Age (§13.5, §15.5). Used when a player is created, not each year.
 */
export function abilityAtAge(potential: number, age: number, th: { peak: number; decline: number }, rng: Rng): number {
    if (age < th.peak) return potential - (th.peak - age) * ENTRY_GAP_PER_YEAR * Math.max(0.2, rng.normal(1, 0.3))
    if (age <= th.decline) return potential
    let loss = 0
    for (let k = 0; k < Math.floor(age - th.decline); k++) loss += DEVELOPMENT.declineBase + DEVELOPMENT.declinePerYear * k
    return potential - loss
}

/**
 * Most players arrive unknown; an exceptional prospect sometimes arrives with a name (Popularity
 * §16.2). Fame is a positive relationship with the public, so good character helps a little.
 * ROUGH until the Player Universe design revisits creation.
 */
function initialFame(potential: number, character: number, rng: Rng): number {
    const x = FAME.exceptional
    const f = potential >= x.potentialAtLeast && rng.next() < x.chance ? x : FAME.typical
    const nudge = (character - 50) * FAME.characterInfluence * (f.mean / FAME.typical.mean) ** 0.5
    return Math.round(Math.min(f.max, Math.max(f.min, rng.bell(f.mean, f.sd, f.min, f.max) + nudge)))
}

export function makePlayer(a: {
    id: string; year: number; position: Position; teamId: string | null
    age: number; ability: number; potential: number; rng: Rng
    }): Player {

    const { id, year, position, teamId, age, rng } = a
    const bias = POSITION_BIAS[position]
    const meanBias = RATING_KEYS.reduce((t, k) => t + (bias[k] ?? 0), 0) / RATING_KEYS.length
    const rate = (key: keyof PlayerRatings) => clampRating(a.ability + (bias[key] ?? 0) - meanBias + rng.normal(0, ABILITY.attributeSd))

    const ratings = Object.fromEntries(RATING_KEYS.map((k) => [k, rate(k)])) as unknown as PlayerRatings
    const potential = Math.max(Math.round(overallOf(ratings)), clampRating(a.potential))
    const character = rng.bell(CHARACTER.mean, CHARACTER.sd, 1, 100)
    const fame = initialFame(potential, character, rng)

    // Happiness starts neutral; the labor step sets each contracted player's real value.
    return {
        id, ...nameOf(rng, year), birthYear: year - age, position, ratings, potential, fame, character, teamId,
        happiness: 50, unavailability: [], lastContractYear: teamId ? year : null, seasons: 0,
    }
}

/** Founding staff arrive with careers behind them (§22.1); later candidates start young and unproven (§22.4). */
const staffAge = (rng: Rng, founding: boolean, mean: number, sd: number, min: number, max: number) =>
    founding ? rng.bell(mean, sd, min, max) : rng.bell(STAFF.entryAge.mean, STAFF.entryAge.sd, STAFF.entryAge.min, STAFF.entryAge.max)

const staffRating = (rng: Rng, founding: boolean) =>
    founding ? rng.bell(50, 14) : rng.bell(STAFF.entryRating.mean, STAFF.entryRating.sd)

export function makeCoach(a: { id: string; year: number; teamId: string | null; founding: boolean; rng: Rng }): Coach {
    const { id, year, teamId, founding, rng } = a
    const rate = () => staffRating(rng, founding)
    const ratings: CoachRatings = { offense: rate(), defense: rate(), discipline: rate(), motivation: rate(), tactics: rate(), development: rate() }
    return {
        id, ...nameOf(rng, year), birthYear: year - staffAge(rng, founding, 42, 7, 28, 65), teamId, role: null, ratings,
        entryYear: year, lastNamedYear: null, seasons: 0,
    }
}

export function makeGm(a: { id: string; year: number; teamId: string | null; founding: boolean; rng: Rng }): Gm {
    const { id, year, teamId, founding, rng } = a
    const rate = () => staffRating(rng, founding)
    const ratings: GmRatings = {
        playerEvaluation: rate(), talentIdentification: rate(), tradeNegotiation: rate(),
        rosterManagement: rate(), contractManagement: rate(),
    }
    return {
        id, ...nameOf(rng, year), birthYear: year - staffAge(rng, founding, 45, 7, 30, 68), teamId, ratings,
        entryYear: year, lastNamedYear: null, seasons: 0,
    }
}
