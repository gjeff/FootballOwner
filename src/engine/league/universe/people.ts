import { firstNamesFor, SURNAMES } from '@/data/names'
import { CHARACTER, FAME } from '@/data/popularity'
import { ATTRIBUTE_KEYS, ATTRIBUTE_SD, BODY, BODY_SPREAD, biasFor, DURABILITY, offenseRole, OPPOSITE_SIDE } from '@/data/players'
import { ABILITY, DEVELOPMENT, ENTRY_GAP_PER_YEAR, STAFF } from '@/data/talent'
import { COACH_PASS_TENDENCY_ANCHORS, SPECIALTY } from '@/data/staff'
import { clampSpecialty, formConsensus, initialUncertainty } from '../../staff/staff'
import type { Coach, CoachRatings, Gm, GmRatings, Player, PlayerAttributes, Position } from '@/types/people'
import { interpolate } from '../../util/interpolate'
import { inverseNormal } from '../../util/normal'
import { easeTop } from '../../util/ease'
import type { Rng } from '../../util/rng'
import { capabilityAt } from './ratings'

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
 * A new player's standing in his cohort (§9.3) on the ability scale: drawn from the part of the
 * bell curve the league recruits from, plus individual variation and, for a gifted few, far more
 * (ABILITY.gifted; Jeff, Dec 28). Used only while creating him
 * (to place his current ability for his age, and his initial Fame); never stored as a ceiling
 * (Talent Pool §12.8, Player Attributes §2).
 */
export function drawProspect(cohort: Cohort, rng: Rng): number {
    const f = Math.min(0.5, cohort.classSize / Math.max(1, cohort.supply))
    const z = inverseNormal(1 - f * (1 - rng.next())) // uniform within the top f
    const G = ABILITY.gifted
    const share = Math.min(G.maxShare, ((G.perMillion / 1_000_000) * cohort.supply) / Math.max(1, cohort.classSize))
    const gift = rng.next() < share ? G.least - G.mean * Math.log(1 - rng.next()) : 0
    return easeTop(ABILITY.reference + ABILITY.depthScale * (z - ABILITY.zReference) +
        ABILITY.devScale * (cohort.developmentEnvironment - 100) + rng.normal(0, ABILITY.individualSd) + gift, ABILITY.easeAbove)
}

/**
 * Current ability at an age, from his cohort standing: still growing before the Peak
 * Development Age, fading past the Decline Age (§13.5, §15.5). Used when a player is created. A
 * rookie has at least `learning` years of growth ahead of him, whatever his age (Jeff, Dec 28).
 */
export function abilityAtAge(potential: number, age: number, th: { peak: number; decline: number; fade: number }, rng: Rng, learning = 0): number {
    const ahead = Math.max(th.peak - age, learning)
    if (ahead > 0) return potential - ahead * ENTRY_GAP_PER_YEAR * Math.max(0.2, rng.normal(1, 0.3))
    if (age <= th.decline) return potential
    let loss = 0
    for (let k = 0; k < Math.floor(age - th.decline); k++) loss += DEVELOPMENT.declineBase + DEVELOPMENT.declinePerYear * k
    return potential - loss * th.fade
}

/**
 * Most players arrive unknown; an exceptional prospect sometimes arrives with a name (Popularity
 * §16.2). Fame is a positive relationship with the public, so good character helps a little.
 * ROUGH until the Player Universe design revisits creation.
 */
function initialFame(prospect: number, character: number, rng: Rng): number {
    const x = FAME.exceptional
    const f = prospect >= x.potentialAtLeast && rng.next() < x.chance ? x : FAME.typical
    const nudge = (character - 50) * FAME.characterInfluence * (f.mean / FAME.typical.mean) ** 0.5
    return Math.round(Math.min(f.max, Math.max(f.min, rng.bell(f.mean, f.sd, f.min, f.max) + nudge)))
}

const clampFine = (v: number) => Math.min(100, Math.max(1, v))

/**
 * Attributes around a target capability: position strengths and weaknesses plus individual
 * spread, then shifted together so his football capability lands on `ability` (the Talent Pool
 * scale stays calibrated). Durability is drawn separately: it isn't football capability.
 */
function makeAttributes(position: Position, secondary: Position | null, ability: number, rng: Rng): PlayerAttributes {
    const bias = biasFor(position, secondary)
    const raw = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, ability + (bias[k] ?? 0) + rng.normal(0, ATTRIBUTE_SD)])) as unknown as PlayerAttributes
    // Two passes: clamping can move the result, so correct once more.
    let attrs = raw
    for (let i = 0; i < 2; i++) {
        const shift = ability - capabilityAt(position, secondary, attrs)
        attrs = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, clampFine(attrs[k] + shift)])) as unknown as PlayerAttributes
    }
    const rounded = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, clampRating(attrs[k])])) as unknown as PlayerAttributes
    return { ...rounded, durability: clampRating(rng.normal(DURABILITY.initial.mean, DURABILITY.initial.sd)) }
}

/**
 * The stored secondary position from the automatic opposite-side assignment (Gameplay Baselines
 * §9; Jeff, Dec 11). Every player is two-way for now; specialists (null) arrive with relaxed
 * substitution rules and specialized cohorts.
 */
function oppositeSide(position: Position, rng: Rng): Position | null {
    const options = OPPOSITE_SIDE[position]
    return options ? rng.pickWeighted(options) : null
}

/** Descriptive height and weight (§2): era and position group, stronger men a little heavier. PLACEHOLDER sizes. */
function body(position: Position, year: number, strengthAboveAbility: number, rng: Rng) {
    const b = BODY[offenseRole({ position })]
    const heightInches = Math.round(rng.normal(interpolate(b.height, year), BODY_SPREAD.heightSd))
    const mean = interpolate(b.weight, year)
    const weightPounds = Math.round(rng.normal(mean, mean * BODY_SPREAD.weightSd) + strengthAboveAbility * BODY_SPREAD.weightPerStrength)
    return { heightInches, weightPounds }
}

export function makePlayer(a: {
    id: string; year: number; position: Position; teamId: string | null
    age: number; ability: number; prospect: number; rng: Rng
    /** One-way specialist (no other-side assignment): players developed under unlimited substitution. */
    specialist?: boolean
    }): Player {

    const { id, year, position, teamId, age, rng } = a
    const secondaryPosition = a.specialist ? null : oppositeSide(position, rng)
    const attributes = makeAttributes(position, secondaryPosition, a.ability, rng)
    const character = rng.bell(CHARACTER.mean, CHARACTER.sd, 1, 100)
    const fame = initialFame(Math.max(a.prospect, a.ability), character, rng)

    // Happiness starts neutral; the labor step sets each contracted player's real value.
    return {
        id, ...nameOf(rng, year), birthYear: year - age, position, secondaryPosition, attributes,
        ...body(position, year, attributes.strength - a.ability, rng),
        fame, character, teamId, contract: null, happiness: 50, unavailability: [], lastContractYear: teamId ? year : null, seasons: 0, fatigue: 0,
    }
}

/** Founding staff arrive with careers behind them (§22.1); later candidates start young and unproven (§22.4). */
const staffAge = (rng: Rng, founding: boolean, mean: number, sd: number, min: number, max: number) =>
    founding ? rng.bell(mean, sd, min, max) : rng.bell(STAFF.entryAge.mean, STAFF.entryAge.sd, STAFF.entryAge.min, STAFF.entryAge.max)

const staffRating = (rng: Rng, founding: boolean) =>
    founding ? rng.bell(50, 14) : rng.bell(STAFF.entryRating.mean, STAFF.entryRating.sd)

/** Known characteristics and a consensus formed from what the industry has seen of him (General Management & Coaching §3, §8). */
function staffBasics(rng: Rng, age: number) {
    return {
        specialty: Math.round(clampSpecialty(rng.normal(50, SPECIALTY.initialSd))),
        uncertainty: initialUncertainty(age, 0),
    }
}

export function makeCoach(a: { id: string; year: number; teamId: string | null; founding: boolean; rng: Rng }): Coach {
    const { id, year, teamId, founding, rng } = a
    const rate = () => staffRating(rng, founding)
    const ratings: CoachRatings = { evaluation: rate(), development: rate(), tactician: rate(), motivator: rate(), disciplinarian: rate() }
    const age = staffAge(rng, founding, 42, 7, 28, 65)
    const { specialty, uncertainty } = staffBasics(rng, age)
    return {
        id, ...nameOf(rng, year), birthYear: year - age, teamId, role: null, ratings,
        consensus: formConsensus(ratings, uncertainty, rng), consensusAtHire: null,
        specialty, passTendency: rng.bell(interpolate(COACH_PASS_TENDENCY_ANCHORS, year), 14, 5, 95), defenseTendency: rng.bell(50, 14, 5, 95),
        salary: 0, roleSince: null, career: [],
        entryYear: year, lastNamedYear: null, seasons: 0,
    }
}

export function makeGm(a: { id: string; year: number; teamId: string | null; founding: boolean; rng: Rng }): Gm {
    const { id, year, teamId, founding, rng } = a
    const rate = () => staffRating(rng, founding)
    const ratings: GmRatings = { evaluation: rate(), scoutingOperations: rate(), negotiation: rate(), rosterManagement: rate() }
    const age = staffAge(rng, founding, 45, 7, 30, 68)
    const { specialty, uncertainty } = staffBasics(rng, age)
    return {
        id, ...nameOf(rng, year), birthYear: year - age, teamId, ratings,
        consensus: formConsensus(ratings, uncertainty, rng), consensusAtHire: null,
        specialty, salary: 0, roleSince: null, career: [],
        entryYear: year, lastNamedYear: null, seasons: 0,
    }
}
