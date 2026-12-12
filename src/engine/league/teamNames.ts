import { MASCOT_STADIUM_CHANCE, MASCOTS, STADIUM_SUFFIXES } from '@/data/teamNames'
import type { Franchise } from '@/types/game'
import type { City } from '@/data/cities'
import type { Rng } from '../util/rng'

/** Mascots for AI teams, none repeated and none matching one already taken. */
export function pickMascots(count: number, taken: string[], rng: Rng): string[] {
  const pool = MASCOTS.filter((m) => !taken.includes(m))
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    if (!pool.length) pool.push(...MASCOTS) // list exhausted: repeats are better than blanks
    const m = rng.pick(pool)
    pool.splice(pool.indexOf(m), 1)
    out.push(m)
  }
  return out
}

/** "Canton Gridiron", "Bulldogs Park". Use this whenever a stadium is founded or built. */
export function stadiumName(team: Pick<Franchise, 'name' | 'mascot'>, enclosed: boolean, rng: Rng): string {
  const suffixes = STADIUM_SUFFIXES.filter((s) => enclosed || !s.enclosedOnly)
  const suffix = rng.pick(suffixes).name
  const place = team.mascot && rng.next() < MASCOT_STADIUM_CHANCE ? team.mascot : team.name
  return `${place} ${suffix}`
}

// Team abbreviations (Jeff, Dec 12): two or three capital letters, set on the New Game city page
// for the owner's team and defaulted from the city everywhere else. They must be unique in the
// league, so a second team in a city adds its mascot's initial ("LA" then "LAC", "NY" then "NYG").

/** Capital letters only, at most three. */
export const cleanAbbreviation = (text: string) => text.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)
export const isValidAbbreviation = (text: string) => /^[A-Z]{2,3}$/.test(text)

/** The city's usual code: its own when it has one, else initials of a multi-word name ("NY", "SLC"), else the first three letters. */
export function cityAbbreviation(city: Pick<City, 'name' | 'abbr'>): string {
  if (city.abbr) return city.abbr
  const words = city.name.split(/[\s.-]+/).filter(Boolean)
  return cleanAbbreviation(words.length > 1 ? words.map((w) => w[0]).join('') : city.name)
}

/** The city's code, made unique against those already taken (mascot initial, then a number). */
export function uniqueAbbreviation(city: Pick<City, 'name' | 'abbr'>, mascot: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = cityAbbreviation(city)
  const initial = cleanAbbreviation(mascot).charAt(0)
  for (const option of [base, initial ? base.slice(0, 2) + initial : '']) if (option && !used.has(option)) return option
  for (let n = 2; ; n++) {
    const option = base.slice(0, 2) + String(n)
    if (!used.has(option)) return option
  }
}

export const teamFullName = (team: Pick<Franchise, 'name' | 'mascot'>) =>
  team.mascot ? `${team.name} ${team.mascot}` : team.name
