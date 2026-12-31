import { PICK_CHART, TRADES } from '@/data/acquisition'
import type { DraftState, PickRef } from '@/types/acquisition'
import type { GameState } from '@/types/game'
import { numberRule, optionRule } from '../rules/rules'
import { interpolate } from '../util/interpolate'
import { acquisitionFor } from './contracts'

// Draft picks as trade assets (Player Acquisition §6-§7). A pick is its original franchise's
// selection in a round of a year's Draft; ownership changes only by trade. Values come from a
// Jimmy Johnson-style chart adapted to the league's size, with this year's class size, the
// estimated draft position and a time discount (Win Now/Future) for future picks.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const samePick = (a: PickRef, b: PickRef) => a.year === b.year && a.round === b.round && a.original === b.original && !a.extra === !b.extra
export const pickLabel = (p: PickRef) => `${p.year} round ${p.round}${p.extra ? ' extra' : ''}`

/** Every pick of a round: one for each club, and the extra ones new clubs get the year they join. */
export function roundPicks(s: GameState, year: number, round: number): PickRef[] {
  const x = s.acquisition.expansion
  return [
    ...s.franchises.map((f): PickRef => ({ year, round, original: f.id })),
    ...(x?.extraPicks && x.year === year ? x.teamIds.map((original): PickRef => ({ year, round, original, extra: true })) : []),
  ]
}

/** Selection `index` of a Draft: its round, its place in the round, and the pick being used. */
export function slotAt(s: GameState, d: DraftState, index: number): { round: number; at: number; pick: PickRef } {
  const n = s.franchises.length
  let round = 1
  let at = index
  for (;;) {
    const size = d.sizes?.[round - 1] ?? n
    if (at < size) break
    at -= size
    round++
  }
  return { round, at, pick: { year: d.year, round, original: d.order[index]!, ...(at >= n ? { extra: true as const } : {}) } }
}

/** Where a pick falls in a Draft whose order is set, from 0; -1 if it isn't in it. */
function placeOf(s: GameState, d: DraftState, p: PickRef): number {
  const n = s.franchises.length
  let start = 0
  for (let r = 1; r < p.round; r++) start += d.sizes?.[r - 1] ?? n
  const end = start + (d.sizes?.[p.round - 1] ?? n)
  for (let i = p.extra ? start + n : start; i < (p.extra ? end : start + n); i++) if (d.order[i] === p.original) return i
  return -1
}

/** Who holds a pick now. */
export function pickOwner(s: GameState, p: PickRef): string {
  return acquisitionFor(s).picks.find((x) => samePick(x, p))?.owner ?? p.original
}

/** Picks can be traded whenever the league has a Draft (Jeff, Dec 30: no rule for it, nor for trading players). */
export const picksTradable = (s: GameState) => optionRule(s, 'DRAFT_FORMAT', 'None') !== 'None'

/** Picks a franchise holds that can still be traded: this year's unused ones and the next few years'. */
export function picksOf(s: GameState, teamId: string): PickRef[] {
  if (!picksTradable(s)) return []
  const year = s.clock.leagueYear
  const rounds = numberRule(s, 'DRAFT_ROUNDS', 7)
  const d = acquisitionFor(s).draft
  const used = d && d.year === year ? d.done ? Infinity : d.next : 0
  const out: PickRef[] = []
  for (let y = year; y <= year + TRADES.futureYears; y++) {
    if (y === year && used === Infinity) continue
    for (let round = 1; round <= rounds; round++) {
      for (const p of roundPicks(s, y, round)) {
        if (pickOwner(s, p) !== teamId) continue
        // This year's selections already made are gone.
        if (y === year && d && d.year === year && placeOf(s, d, p) < used) continue
        out.push(p)
      }
    }
  }
  return out
}

const orders = new WeakMap<GameState['franchises'], Map<string, number>>()
/** Each franchise's place by last season's record, worst = 0 (worked out once until the franchises change). */
function worstFirst(franchises: GameState['franchises']): Map<string, number> {
  let order = orders.get(franchises)
  if (!order) {
    const share = (f: GameState['franchises'][number]) => {
      const r = f.seasons.at(-1)
      const g = r ? r.wins + r.losses + r.ties : 0
      return g ? (r!.wins + r!.ties / 2) / g : 0.5
    }
    order = new Map([...franchises].sort((a, b) => share(a) - share(b)).map((f, i) => [f.id, i]))
    orders.set(franchises, order)
  }
  return order
}

/** Where a pick should fall: its actual place once this year's order is set, else estimated from last season. */
export function estimatedOverall(s: GameState, p: PickRef): number {
  const n = s.franchises.length
  const d = acquisitionFor(s).draft
  if (d && d.year === p.year) {
    const i = placeOf(s, d, p)
    if (i >= 0) return i + 1
  }
  // Worst record picks first: rank by last season's win share (future years regress to the middle).
  const rank = worstFirst(s.franchises).get(p.original) ?? -1
  // New clubs pick where the league put them this year.
  const x = s.acquisition.expansion
  if (x?.year === p.year && x.teamIds.includes(p.original)) return (p.round - 1) * n + (p.extra ? n : x.rookies === 'first' ? 1 : x.rookies === 'middle' ? n / 2 : n)
  const slot = p.year === s.clock.leagueYear ? rank + 1 : (rank + 1 + (n + 1) / 2) / 2
  return (p.round - 1) * n + slot
}

/** Chart points at an overall selection in this league. */
export function chartPoints(s: GameState, overall: number): number {
  const equivalent = (overall * 32) / Math.max(1, s.franchises.length)
  return interpolate(PICK_CHART, equivalent)
}

/**
 * What a pick is worth to a franchise, in chart points: the chart at its estimated place; this
 * year's picks beyond the size of the draft class are worth nothing; future picks discounted.
 */
export function pickPoints(s: GameState, teamId: string, p: PickRef, prospects?: number): number {
  const overall = estimatedOverall(s, p)
  if (p.year === s.clock.leagueYear && prospects !== undefined && overall > prospects) return 0
  const future = ((s.franchises.find((f) => f.id === teamId)?.settings.winNowVsFuture ?? 50) - 50) / 50
  const discount = clamp(TRADES.futureDiscount - TRADES.futureDiscountRange * future, 0, 0.5)
  return chartPoints(s, overall) * (1 - discount) ** (p.year - s.clock.leagueYear)
}

/** Move picks between franchises. */
export function transferPicks(s: GameState, picks: PickRef[], to: string): GameState {
  if (!picks.length) return s
  const a = acquisitionFor(s)
  const rest = a.picks.filter((x) => !picks.some((p) => samePick(p, x)))
  const moved = picks.map((p) => ({ ...p, owner: to })).filter((p) => p.owner !== p.original)
  return { ...s, acquisition: { ...a, picks: [...rest, ...moved] } }
}
