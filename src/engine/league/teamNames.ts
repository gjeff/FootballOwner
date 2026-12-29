import { MASCOT_STADIUM_CHANCE, MASCOTS, STADIUM_SUFFIXES, TEAM_COLORS } from '@/data/teamNames'
import type { Franchise, GameState } from '@/types/game'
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

/** What to call a club where space is short: its location name, in full when another club shares it. */
export const teamShortName = (s: { franchises: readonly Pick<Franchise, 'id' | 'name' | 'mascot'>[] }, team: Pick<Franchise, 'id' | 'name' | 'mascot'>) =>
  s.franchises.some((f) => f.id !== team.id && f.name === team.name) ? teamFullName(team) : team.name

/** What fans call them, "Bears": the mascot, or the location for a team without one. */
export const teamNickname = (team: Pick<Franchise, 'name' | 'mascot'>) => team.mascot || team.name

// ---- Team colors (Jeff, Dec 14) ----

/** Colors for the AI franchises: standard pairs, no main color repeated while the list lasts. */
export function pickTeamColors(count: number, taken: string[], rng: Rng): { primary: string; accent: string }[] {
  const free = TEAM_COLORS.filter((c) => !taken.includes(c.primary.toLowerCase()))
  const pool = [...free]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return Array.from({ length: count }, (_, i) => pool[i] ?? TEAM_COLORS[Math.floor(rng.next() * TEAM_COLORS.length)]!)
}

/** A franchise's colors; an older save without them gets a stable pair from its id. */
export function teamColorsOf(f: Pick<Franchise, 'id'> & { colors?: { primary: string; accent: string } }): { primary: string; accent: string } {
  if (f.colors) return f.colors
  let h = 0
  for (const ch of f.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return TEAM_COLORS[h % TEAM_COLORS.length]!
}

const luminance = (hex: string) => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16)
  const ch = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}
/** Contrast ratio of a color against the game's dark panels. */
const contrastOnDark = (hex: string) => (luminance(hex) + 0.05) / (luminance('#020d04') + 0.05)

/**
 * The color to draw a team in on the dark screens: its main color when it reads, else its accent,
 * else the main color lightened until it does.
 */
export function displayColor(c: { primary: string; accent: string }): string {
  if (contrastOnDark(c.primary) >= 3) return c.primary
  if (contrastOnDark(c.accent) >= 3) return c.accent
  return `color-mix(in srgb, ${c.primary} 45%, white)`
}

/** Whether two colors are hard to tell apart (simple RGB distance). */
export function similarColors(a: string, b: string): boolean {
  const rgb = (hex: string) => {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  if (a.startsWith('color-mix') || b.startsWith('color-mix')) return a === b
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!) < 90
}

/**
 * Two teams' colours for a game (Jeff, Dec 14), as CSS variables: each in its own colors, drawn so
 * they read on the dark screen. When they look alike, the away team wears its accent; failing
 * that, it falls back to the palette's blue. `--team-other` is the side that isn't the owner's.
 */
export function gameColors(s: Pick<GameState, 'franchises' | 'foldedFranchises' | 'userFranchiseId'>, homeId: string, awayId: string): Record<string, string> {
  const colorOf = (id: string) => {
    const f = s.franchises.find((x) => x.id === id) ?? s.foldedFranchises?.find((x) => x.id === id)
    return f ? teamColorsOf(f) : { primary: '#38b764', accent: '#ffffff' }
  }
  const away = colorOf(awayId)
  const h = displayColor(colorOf(homeId))
  let a = displayColor(away)
  if (similarColors(h, a)) a = displayColor({ primary: away.accent, accent: away.primary })
  if (similarColors(h, a)) a = 'var(--chart-2)'
  return { '--team-0': h, '--team-1': a, '--team-other': awayId === s.userFranchiseId ? h : a }
}
