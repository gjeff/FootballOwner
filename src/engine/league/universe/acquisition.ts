import { EMERGENCY } from '@/data/talent'
import { MARKET_ROUNDS } from '@/data/acquisition'
import type { GameState } from '@/types/game'
import type { Player, Position } from '@/types/people'
import { updateTalentRecord } from '@/engine/talent/background'
import { ageThresholds } from '@/engine/talent/thresholds'
import { createRng, type Rng } from '../../util/rng'
import { isAvailable, today } from '../availability'
import { abilityAtAge, drawProspect, makePlayer } from './people'
import { footballCapability } from './ratings'
import { acquisitionFor, contractYears, minimumSalary, positionsOf, regularTemplate, signPlayer } from '../../acquisition/contracts'
import { acceptableSalary, certaintyOf, openBook, pricing, relativeOf, valueOf } from '../../acquisition/pricing'
import { heldPlayers } from '../../acquisition/market'
import { isProspect } from '../../acquisition/draft'

// Completing the required roster (Player Acquisition §8): before the preseason, and through the
// season as injuries, suspensions or a strike open spots on the available roster (Labor §18).
// The GM signs the best available free agent he sees at a price the player accepts this late in
// the year; the required roster overrides the soft payroll target, never the cap. Emergency
// players (Talent Pool §19) come only from real shortages.

/** Rotates who picks first each year, so the same franchise doesn't always get the best player. */
const pickOrder = <T>(items: T[], year: number) => {
  const k = items.length ? year % items.length : 0
  return [...items.slice(k), ...items.slice(0, k)]
}

/**
 * Emergency players (§19): only when the available free agents at a position can't cover the
 * league's open spots there with a choice, i.e. fewer than the open spots plus one. They're
 * worse than anyone already in the pool, with a rare exception.
 */
function emergencyPlayers(state: GameState, players: Player[], position: Position, needed: number, rng: Rng, newId: () => string): Player[] {
  const at = today(state)
  const free = players.filter((p) => p.position === position && !p.teamId && isAvailable(p, at)).length
  const count = needed > 0 ? Math.max(0, needed + 1 - free) : 0
  if (!count) return []
  const atPosition = players.filter((p) => p.position === position).map((p) => footballCapability(p))
  const weakest = atPosition.length ? Math.min(...atPosition) : state.talent.measures.rookieQuality - 15
  const th = ageThresholds(state, position)
  const m = state.talent.measures
  const out: Player[] = []
  for (let i = 0; i < count; i++) {
    const age = rng.bell(EMERGENCY.age.mean, EMERGENCY.age.sd, EMERGENCY.age.min, EMERGENCY.age.max)
    let ability: number
    let prospect: number
    if (rng.next() < EMERGENCY.exceptionalChance) {
      prospect = drawProspect({ classSize: m.annualDemand, supply: m.qualitySupply, developmentEnvironment: m.developmentEnvironment }, rng)
      ability = abilityAtAge(prospect, age, th, rng)
    } else {
      // Develops normally afterwards (§19.4): young ones still grow.
      ability = rng.normal(weakest - EMERGENCY.below, EMERGENCY.sd)
      prospect = ability
    }
    out.push(makePlayer({ id: newId(), year: state.clock.leagueYear, position, teamId: null, age, ability, prospect, rng }))
  }
  return out
}

const IN_SEASON = ['RegularSeason', 'Playoffs', 'Championship']

/**
 * Fill every franchise's available roster up to the regular-season template, position by
 * position. Roster limits apply to available players (Labor Relations §18.2), so an injured or
 * striking player stays under contract and his spot is filled too. In-season signings and
 * replacement players get one-year contracts (Labor §18.4).
 */
export function fillRosters(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const at = today(state)
  const year = state.clock.leagueYear
  let nextId = state.nextEntityId
  const newId = () => `p-${nextId++}`
  let s = state
  let emergency = 0
  const held = heldPlayers(s)
  const inSeason = IN_SEASON.includes(s.clock.phase)
  const teams = pickOrder(s.franchises, year)

  for (const [position, perTeam] of positionsOf(regularTemplate(s))) {
    const open = new Map(teams.map((t) => [t.id, Math.max(0, perTeam - s.players.filter((p) => p.teamId === t.id && p.position === position && isAvailable(p, at)).length)]))
    const needed = [...open.values()].reduce((a, b) => a + b, 0)
    if (!needed) continue
    const extra = emergencyPlayers(s, s.players, position, needed, rng, newId)
    emergency += extra.length
    if (extra.length) s = { ...s, players: [...s.players, ...extra], nextEntityId: nextId }

    const pr = pricing(s)
    const books = new Map(teams.filter((t) => open.get(t.id)! > 0).map((t) => [t.id, openBook(s, t.id, Infinity)]))
    let pool = s.players.filter((p) => p.position === position && !p.teamId && isAvailable(p, at) && !held.has(p.id) && !isProspect(s, p))
    // One at a time around the league, each franchise taking the player it values most.
    for (let round = 0; [...open.values()].some((n) => n > 0); round++) {
      let progress = false
      for (const t of teams) {
        const book = books.get(t.id)
        if (!book || !(open.get(t.id)! > 0)) continue
        const mine = pool.filter((p) => !p.reservedBy || p.reservedBy === t.id)
        if (!mine.length) continue
        const best = mine.reduce((a, b) => (valueOf(s, book, b) > valueOf(s, book, a) ? b : a))
        const value = valueOf(s, book, best)
        // Late in the year he takes less; the required roster may exceed the soft target, never the cap.
        const salary = Math.max(minimumSalary(s), Math.min(acceptableSalary(s, pr, best, { rounds: MARKET_ROUNDS }), book.cap - book.committed))
        const years = inSeason ? 1 : contractYears(s, t.id, best, relativeOf(pr, value), certaintyOf(s, book, best))
        s = signPlayer(s, best.id, t.id, { salary, years })
        book.committed += salary
        pool = pool.filter((p) => p.id !== best.id)
        open.set(t.id, open.get(t.id)! - 1)
        progress = true
      }
      if (!progress) break
    }
  }
  s = { ...s, rngState: rng.state(), nextEntityId: nextId, acquisition: acquisitionFor(s) }
  return emergency ? updateTalentRecord(s, (r) => ({ emergencyPlayers: r.emergencyPlayers + emergency })) : s
}
