import { ATTRIBUTE_KEYS, DEVELOPMENT_INTERIM as I, DURABILITY, PHYSICAL } from '@/data/players'
import { DEVELOPMENT, STAFF } from '@/data/talent'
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

/**
 * One year of a player's natural development (Talent Pool §15, interim formula approved Dec 9):
 * no ceiling. Before his peak he grows by about `gainPerYear`, less once he is already very
 * good, more with good Character and coaching (`coaching` near 1, 0.8-1.2). Skills and football
 * intelligence keep growing a little past the physical peak. In his prime he drifts. Past his
 * Decline Age he loses ground, physical attributes first. Durability matures while young and
 * fades with age (injuries come with the game simulation).
 */
export function developPlayer(p: Player, age: number, th: { peak: number; decline: number }, coaching: number, rng: Rng): Player {
  const D = DEVELOPMENT
  const capability = footballCapability(p)
  const room = Math.min(I.room[1], Math.max(I.room[0], (I.roomCeiling - capability) / (I.roomCeiling - 50)))
  const growth = I.gainPerYear * room * lerp(I.character, p.character / 100) * coaching * Math.max(0, rng.normal(1, D.growthVariation))
  const pastDecline = age - th.decline
  const loss = pastDecline > 0 ? (D.declineBase + D.declinePerYear * (pastDecline - 1)) * Math.max(0, rng.normal(1, D.declineVariation)) : 0
  const next = { ...p.attributes }
  for (const k of ATTRIBUTE_KEYS) {
    if (k === 'durability') continue
    const g = groupOf(k)
    const peak = g === 'physical' ? th.peak : th.peak + I.skillYearsAfterPeak
    let delta: number
    if (age <= peak) delta = growth + rng.normal(0, 0.5)
    else if (pastDecline <= 0) delta = rng.normal(0, D.primeNoise)
    else delta = -loss * I.declineWeight[g]
    next[k] = Math.round(clampFine(p.attributes[k] + delta))
  }
  const dur = age <= DURABILITY.maturesUntil ? DURABILITY.maturation : pastDecline > 0 ? -(DURABILITY.decline + DURABILITY.declinePerYear * (pastDecline - 1)) : 0
  next.durability = Math.round(clampFine(p.attributes.durability + dur + rng.normal(0, 0.3)))
  return { ...p, attributes: next }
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
