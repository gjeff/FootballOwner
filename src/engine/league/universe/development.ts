import { DEVELOPMENT, STAFF } from '@/data/talent'
import type { Coach, CoachRatings, Gm, GmRatings, Player, PlayerRatings } from '@/types/people'
import type { Rng } from '../../util/rng'
import { overallOf } from './ratings'

// Annual natural development and aging (Talent Pool §15, §23-§25), applied at the End of
// League Year for the age each person will be next year. Participation-based development
// (§16) arrives with the Offseason Workouts, Training Camp and game-week phases.

const clampRating = (v: number) => Math.round(Math.min(100, Math.max(1, v)))
const shift = <R extends object>(r: R, delta: (k: keyof R) => number): R =>
  Object.fromEntries((Object.keys(r) as (keyof R)[]).map((k) => [k, clampRating((r[k] as number) + delta(k))])) as R

const DECLINE_MEAN_WEIGHT =
  Object.values(DEVELOPMENT.declineWeights).reduce((a, b) => a + b, 0) / Object.keys(DEVELOPMENT.declineWeights).length

/**
 * One year of a player's natural development (§15.5). Before his peak he closes part of the
 * gap to his potential, faster the closer he is to it, helped by good coaching (`coaching`
 * near 1, 0.8-1.2). In his prime he drifts. Past his Decline Age he loses ratings, physical
 * ones first, a little more each year.
 */
export function developPlayer(p: Player, age: number, th: { peak: number; decline: number }, coaching: number, rng: Rng): Player {
  const D = DEVELOPMENT
  let ratings: PlayerRatings
  if (age <= th.peak) {
    const gap = Math.max(0, p.potential - overallOf(p.ratings))
    const gain = (gap / Math.max(1, th.peak - age + 1)) * Math.max(0, rng.normal(1, D.growthVariation)) * coaching
    ratings = shift(p.ratings, () => gain + rng.normal(0, 0.5))
  } else if (age <= th.decline) {
    ratings = shift(p.ratings, () => rng.normal(0, D.primeNoise))
  } else {
    const loss = (D.declineBase + D.declinePerYear * (age - th.decline - 1)) * Math.max(0, rng.normal(1, D.declineVariation))
    ratings = shift(p.ratings, (k) => -loss * (D.declineWeights[k] / DECLINE_MEAN_WEIGHT))
  }
  // Potential is his ceiling: if he's outgrown it, the ceiling was wrong.
  return { ...p, ratings, potential: Math.max(p.potential, Math.round(overallOf(ratings))) }
}

const gain = (rng: Rng, [mean, sd]: [number, number]) => rng.normal(mean, sd)
const declineLoss = (rng: Rng, age: number, decline: number) =>
  -Math.max(0, rng.normal(STAFF.decline.base + STAFF.decline.perYear * (age - decline), STAFF.decline.sd))

/**
 * A coach's year (§23): broad growth while young, mostly in his natural specialty (offense or
 * defense, whichever is stronger); then growth shaped by the named job he held; little after
 * 50; fading past the era's Decline Age. An occasional breakout keeps the future uncertain.
 */
export function developCoach(c: Coach, age: number, decline: number, rng: Rng): Coach {
  const S = STAFF
  let delta: (k: keyof CoachRatings) => number
  if (age >= decline) {
    delta = () => declineLoss(rng, age, decline)
  } else if (age < S.broadUntil) {
    const specialty: keyof CoachRatings = c.ratings.defense > c.ratings.offense ? 'defense' : 'offense'
    const leap = rng.next() < S.breakout.chance ? S.breakout.gain : 0
    delta = (k) => gain(rng, k === specialty ? S.specialty : S.broad) + leap
  } else if (age < S.roleUntil) {
    const leap = rng.next() < S.breakout.chance / 2 ? S.breakout.gain : 0
    const focus: Record<string, (keyof CoachRatings)[]> = {
      HC: ['discipline', 'motivation', 'tactics', 'development'],
      OC: ['offense', 'tactics'],
      DC: ['defense', 'tactics'],
    }
    const main = c.role ? focus[c.role]! : []
    delta = (k) => gain(rng, !c.role ? S.idle : main.includes(k) ? S.role : S.roleOther) + leap
  } else {
    delta = () => gain(rng, S.late)
  }
  return { ...c, ratings: shift(c.ratings, delta) }
}

/** A General Manager's year (§24): the same lifecycle, with management skills. */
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
  return { ...g, ratings: shift(g.ratings, delta) }
}
