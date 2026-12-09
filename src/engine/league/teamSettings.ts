import type { GameState, TeamSettings } from '@/types/game'
import { rebalanceAllocation } from './allocation'
import { baselineTeamSettings } from './defaults'
import { hasRule } from '../rules/rules'

// Editing an owner's Team Settings (Draft 13 §2). Settings persist with no annual confirmation;
// they guide the GM, scouts and coaches whenever they act, so they can be changed at any time.

export type AllocationKey = keyof TeamSettings['allocation']
export type SliderKey = Exclude<keyof TeamSettings, 'allocation'>

const ALLOCATION_KEYS: AllocationKey[] = ['offense', 'defense', 'specialTeams']
const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)))

function withSettings(s: GameState, teamId: string, edit: (t: TeamSettings) => TeamSettings): GameState {
  return { ...s, franchises: s.franchises.map((f) => (f.id === teamId ? { ...f, settings: edit(f.settings) } : f)) }
}

export const PHILOSOPHY_KEYS: SliderKey[] = ['offensivePhilosophy', 'defensivePhilosophy']

/**
 * Roster philosophies are run-versus-pass preferences, so they mean nothing until the forward
 * pass is legal: until then they lock to all running (0) and can't be edited. The stored value
 * is kept and applies once passing arrives.
 */
export const philosophyLocked = (s: GameState) => !hasRule(s, 'FORWARD_PASS_ALLOWED')

/** The settings the GM, scouts and coaches act on: stored settings with any rules locks applied. */
export function effectiveTeamSettings(s: GameState, t: TeamSettings): TeamSettings {
  return philosophyLocked(s) ? { ...t, offensivePhilosophy: 0, defensivePhilosophy: 0 } : t
}

export function setTeamSetting(s: GameState, teamId: string, key: SliderKey, value: number): GameState {
  if (PHILOSOPHY_KEYS.includes(key) && philosophyLocked(s)) return s
  return withSettings(s, teamId, (t) => ({ ...t, [key]: clamp(value) }))
}

/** Set one share of the 100-point allocation; the other two rescale in proportion (0-100 extremes allowed). */
export function setTeamAllocation(s: GameState, teamId: string, key: AllocationKey, value: number): GameState {
  return withSettings(s, teamId, (t) => ({
    ...t,
    allocation: rebalanceAllocation(t.allocation, ALLOCATION_KEYS, key, value) as TeamSettings['allocation'],
  }))
}

/** Back to the league default for this year, for the given settings. */
export function resetTeamSettings(s: GameState, teamId: string, keys: (keyof TeamSettings)[]): GameState {
  const base = baselineTeamSettings(s.clock.leagueYear)
  return withSettings(s, teamId, (t) => {
    const next = { ...t }
    for (const k of keys) (next as Record<string, unknown>)[k] = k === 'allocation' ? { ...base.allocation } : base[k]
    return next
  })
}

/** League average of each setting across the other franchises: the dotted marker on each slider. */
export function leagueAverageSettings(s: GameState): TeamSettings {
  const others = s.franchises.filter((f) => f.id !== s.userFranchiseId)
  const list = others.length ? others : s.franchises
  const avg = (pick: (t: TeamSettings) => number) => Math.round(list.reduce((n, f) => n + pick(f.settings), 0) / list.length)
  return {
    allocation: { offense: avg((t) => t.allocation.offense), defense: avg((t) => t.allocation.defense), specialTeams: avg((t) => t.allocation.specialTeams) },
    offensivePhilosophy: avg((t) => t.offensivePhilosophy),
    defensivePhilosophy: avg((t) => t.defensivePhilosophy),
    winNowVsFuture: avg((t) => t.winNowVsFuture),
    depthVsStarPower: avg((t) => t.depthVsStarPower),
    coachingSupportBudget: avg((t) => t.coachingSupportBudget),
    scoutingBudget: avg((t) => t.scoutingBudget),
  }
}
