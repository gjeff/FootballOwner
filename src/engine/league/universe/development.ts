import { ATTRIBUTE_KEYS, DEVELOPMENT_INTERIM as I, DURABILITY, PHYSICAL } from '@/data/players'
import { CAMP } from '@/data/trainingCamp'
import { DEVELOPMENT, STAFF } from '@/data/talent'
import { STAFF_DEVELOPMENT } from '@/data/staff'
import { clampSpecialty } from '../../staff/staff'
import type { Coach, CoachRatings, Gm, GmRatings, Player, PlayerAttributes } from '@/types/people'
import type { Rng } from '../../util/rng'
import { footballCapability } from './ratings'

// Annual natural development and aging (Talent Pool §15, §23-§25), applied at the End of
// League Year for the age each person will be next year. Participation-based development
// (§16) arrives with the Offseason Workouts, Training Camp and game-week phases.

const clampRating = (v: number) => Math.round(Math.min(100, Math.max(1, v)))
const shift = <R extends object>(r: R, delta: (k: keyof R) => number): R =>
  Object.fromEntries((Object.keys(r) as (keyof R)[]).map((k) => [k, clampRating((r[k] as number) + delta(k))])) as R

const clampFine = (v: number) => Math.min(100, Math.max(1, v))
const groupOf = (k: keyof PlayerAttributes) => (PHYSICAL.includes(k) ? 'physical' : k === 'intelligence' || k === 'discipline' ? 'mental' : 'technical')
const lerp = ([lo, hi]: [number, number], t: number) => lo + (hi - lo) * Math.min(1, Math.max(0, t))

/** An ordinary year's growth before the peak, by how good he already is and his Character. */
const growthPerYear = (capability: number, character: number) =>
  I.gainPerYear * Math.min(I.room[1], Math.max(I.room[0], (I.roomCeiling - capability) / (I.roomCeiling - 50))) * lerp(I.character, character / 100)

/**
 * What an evaluator would expect of him by his peak (Jeff, Dec 28): the development rule applied to
 * what he sees, with ordinary coaching and luck.
 */
export const expectedGrowth = (capability: number, character: number, years: number) => growthPerYear(capability, character) * Math.max(0, years)

/** Seasons of a rookie's first growth still to come (0 for the founding population, who arrive as they are). */
export const learningLeft = (p: Pick<Player, 'entryYear' | 'seasons'>) => (p.entryYear === undefined ? 0 : Math.max(0, DEVELOPMENT.learningYears - p.seasons))

/** The unusual years of a growing player: a leap, a lost season, or (mostly) neither. */
function turn(character: number, coaching: number, rng: Rng): number {
  const D = DEVELOPMENT
  const favor = lerp([0.6, 1.4], character / 100) * coaching
  const roll = rng.next()
  if (roll < D.breakout.chance * favor) return lerp(D.breakout.gain, rng.next())
  if (roll > 1 - D.setback.chance * (2 - Math.min(1.6, favor))) return -lerp(D.setback.loss, rng.next())
  return 0
}

/** Whether an attribute group is still growing at an age (or in his first pro seasons). */
const growing = (g: 'physical' | 'technical' | 'mental', age: number, th: { peak: number }, learning: boolean) =>
  learning || age <= (g === 'physical' ? th.peak : th.peak + I.skillYearsAfterPeak)

/**
 * What an even, ordinary Training Camp is worth to him, in points per attribute group (Jeff, Dec
 * 30). It isn't extra: `developPlayer` takes the same amount out of the rest of his year.
 */
export function campGrowth(p: Player, age: number, th: { peak: number; decline: number }, coaching: number): Record<'physical' | 'technical' | 'mental', number> {
  // The season ahead isn't counted in `seasons` yet.
  const learning = p.entryYear !== undefined && p.seasons + 1 <= DEVELOPMENT.learningYears
  const share = CAMP.growthShare * growthPerYear(footballCapability(p), p.character) * coaching
  const of = (g: 'physical' | 'technical' | 'mental') => (growing(g, age, th, learning) ? share : CAMP.tuneUp[g])
  return { physical: of('physical'), technical: of('technical'), mental: of('mental') }
}

/** Points an ordinary player loses in the year he reaches an age: nothing before his Decline Age, more every year after. */
const yearlyFade = (age: number, th: { decline: number; fade: number }) =>
  age > th.decline ? (DEVELOPMENT.declineBase + DEVELOPMENT.declinePerYear * Math.max(0, age - th.decline - 1)) * th.fade : 0

/** What anyone in football expects age to take from him that year: the ordinary loss, without his own luck. */
export function expectedFade(p: Player, age: number, th: { decline: number; fade: number }): PlayerAttributes {
  const loss = yearlyFade(age, th)
  if (!loss) return p.attributes
  return Object.fromEntries(Object.entries(p.attributes).map(([k, v]) => [k, k === 'durability' ? v : v - loss * I.declineWeight[groupOf(k as keyof PlayerAttributes)]])) as unknown as PlayerAttributes
}

/**
 * One year of a player's natural development (Talent Pool §15, interim formula approved Dec 9):
 * no ceiling. Before his peak he grows by about `gainPerYear`, less once he is already very
 * good, more with good Character and coaching (`coaching` near 1, 0.8-1.2). Skills and football
 * intelligence keep growing a little past the physical peak. In his prime he drifts. Past his
 * Decline Age he loses ground, physical attributes first. Durability matures while young and
 * fades with age (injuries come with the game simulation). `camp`: he was under contract at Training
 * Camp, which already gave him its part of the year.
 */
export function developPlayer(p: Player, age: number, th: { peak: number; decline: number; fade: number }, coaching: number, rng: Rng, camp = false): Player {
  const D = DEVELOPMENT
  const capability = footballCapability(p)
  const growth = growthPerYear(capability, p.character) * coaching * Math.max(0, rng.normal(1, D.growthVariation))
  // `seasons` already counts the season just played.
  const learning = p.entryYear !== undefined && p.seasons <= D.learningYears
  const leap = age <= th.peak || learning ? turn(p.character, coaching, rng) : 0
  const pastDecline = age - th.decline
  const loss = pastDecline > 0 ? yearlyFade(age, th) * Math.max(0, rng.normal(1, D.declineVariation)) : 0
  const next = { ...p.attributes }
  for (const k of ATTRIBUTE_KEYS) {
    if (k === 'durability') continue
    const g = groupOf(k)
    let delta: number
    const up = growing(g, age, th, learning)
    if (up) delta = growth * (camp ? 1 - CAMP.growthShare : 1) + leap + rng.normal(0, 0.5)
    else if (pastDecline <= 0) delta = rng.normal(0, D.primeNoise)
    else delta = -loss * I.declineWeight[g]
    // What camp sharpened in a veteran wears off over the season.
    const worn = camp && !up && CAMP.tuneUp[g] ? Math.floor(CAMP.tuneUp[g] + rng.next()) : 0
    next[k] = Math.round(clampFine(p.attributes[k] + delta - worn))
  }
  const dur = age <= DURABILITY.maturesUntil ? DURABILITY.maturation : pastDecline > 0 ? -(DURABILITY.decline + DURABILITY.declinePerYear * (pastDecline - 1)) : 0
  next.durability = Math.round(clampFine(p.attributes.durability + dur + rng.normal(0, 0.3)))
  return { ...p, attributes: next }
}

const gain = (rng: Rng, [mean, sd]: [number, number]) => rng.normal(mean, sd)
const declineLoss = (rng: Rng, age: number, decline: number) =>
  -Math.max(0, rng.normal(STAFF.decline.base + STAFF.decline.perYear * (age - decline), STAFF.decline.sd))

/** Specialty moves slowly toward the side he gains experience on (§9); an HC's toward balance. */
function driftSpecialty(specialty: number, toward: number, rate = 1): number {
    const step = STAFF_DEVELOPMENT.specialtyDrift * rate
    const next = specialty + Math.max(-step, Math.min(step, toward - specialty))
    return Math.round(clampSpecialty(next) * 10) / 10
}

/**
 * Where his experience pulls his specialty: OC/DC toward their unit, an HC toward balance, and
 * anyone else (abstract jobs, a GM) a little further toward the side he already leans to.
 */
const experienceTarget = (specialty: number, role: 'HC' | 'OC' | 'DC' | null) =>
    role === 'OC' ? 100 : role === 'DC' ? 0 : role === 'HC' ? 50 : Math.abs(specialty - 50) < 5 ? specialty : specialty > 50 ? 100 : 0
/** Abstract experience moves it at half the rate of a named job. */
const driftRate = (role: string | null) => (role ? 1 : 0.5)

const wander = (v: number, rng: Rng) => Math.round(Math.min(95, Math.max(5, v + rng.normal(0, STAFF_DEVELOPMENT.tendencyDriftSd))))

/**
 * A coach's year (§9; Talent Pool §23): broad growth while young (abstract jobs count), then
 * growth that depends increasingly on a named job; little after 50; fading past the era's
 * Decline Age. Evaluation, development and tactics grow with experience; motivation and
 * discipline are steadier. Better effective ability on his experienced side comes from the
 * specialty drifting that way, not from separate offense and defense copies of each rating.
 */
export function developCoach(c: Coach, age: number, decline: number, rng: Rng): Coach {
    const S = STAFF
    const steady = (k: keyof CoachRatings) => (k === 'motivator' || k === 'disciplinarian' ? STAFF_DEVELOPMENT.stableShare : 1)
    let delta: (k: keyof CoachRatings) => number
    if (age >= decline) {
        delta = () => declineLoss(rng, age, decline)
    } else if (age < S.broadUntil) {
        const leap = rng.next() < S.breakout.chance ? S.breakout.gain : 0
        delta = (k) => (gain(rng, S.broad) + leap) * steady(k)
    } else if (age < S.roleUntil) {
        const leap = rng.next() < S.breakout.chance / 2 ? S.breakout.gain : 0
        // Named jobs develop the skills they use most: an HC everything, a coordinator his unit's teaching and tactics.
        const focus: Record<string, (keyof CoachRatings)[]> = {
            HC: ['evaluation', 'development', 'tactician', 'motivator', 'disciplinarian'],
            OC: ['development', 'tactician', 'evaluation'],
            DC: ['development', 'tactician', 'evaluation'],
        }
        const main = c.role ? focus[c.role]! : []
        delta = (k) => (gain(rng, !c.role ? S.idle : main.includes(k) ? S.role : S.roleOther) + leap) * steady(k)
    } else {
        delta = () => gain(rng, S.late)
    }
    return {
        ...c,
        ratings: shift(c.ratings, delta),
        specialty: driftSpecialty(c.specialty, experienceTarget(c.specialty, c.role), driftRate(c.role)),
        passTendency: wander(c.passTendency, rng),
        defenseTendency: wander(c.defenseTendency, rng),
    }
}

/** A General Manager's year (§9; Talent Pool §24): the same lifecycle, with management skills. */
export function developGm(g: Gm, age: number, decline: number, rng: Rng): Gm {
    const S = STAFF
    const employed = !!g.teamId
    let delta: (k: keyof GmRatings) => number
    if (age >= decline) delta = () => declineLoss(rng, age, decline)
    else if (age < S.broadUntil) {
        const leap = rng.next() < S.breakout.chance ? S.breakout.gain : 0
        delta = () => gain(rng, S.broad) + leap
    } else if (age < S.roleUntil) delta = () => gain(rng, employed ? S.role : S.idle)
    else delta = () => gain(rng, S.late)
    // A GM's evaluation leans further toward the side he has always known better.
    return { ...g, ratings: shift(g.ratings, delta), specialty: driftSpecialty(g.specialty, experienceTarget(g.specialty, null), 0.5) }
}
