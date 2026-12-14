import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame } from '../testSupport'
import { rosterRows } from './rosterView'

// Roster sides (Jeff, Dec 14): Off / Def / ST.

const game = (startYear: number, cityId: string) =>
  createStaffedGame({ startYear, cityId, teamLocationName: 'Home', leagueName: 'L', teamCount: getEra(startYear).teams.default, options: buildOptions('normal', getEra(startYear)) }, 5)

describe('roster sides', () => {
  it('shows every one-platoon player again at his defensive position', () => {
    const s = game(1890, 'canton-oh')
    const off = rosterRows(s, s.userFranchiseId, 'coach', 'off')
    const def = rosterRows(s, s.userFranchiseId, 'coach', 'def')
    expect(def.map((r) => r.id).sort()).toEqual(off.map((r) => r.id).sort())
    const players = new Map(s.players.map((p) => [p.id, p]))
    for (const r of def) expect(r.position).toBe(players.get(r.id)!.secondaryPosition ?? players.get(r.id)!.position)
    expect(def.some((r) => r.starter)).toBe(true)
    // Defense isn't just a relabelled offense.
    expect(def.some((r) => r.value !== off.find((o) => o.id === r.id)!.value)).toBe(true)
  })

  it('splits a two-platoon roster by side', () => {
    const s = game(2026, 'chicago-il')
    const off = rosterRows(s, s.userFranchiseId, 'coach', 'off')
    const def = rosterRows(s, s.userFranchiseId, 'coach', 'def')
    expect(off.every((r) => ['QB', 'RB', 'WR', 'TE', 'OL'].includes(r.position))).toBe(true)
    expect(def.every((r) => ['DL', 'EDGE', 'LB', 'DB'].includes(r.position))).toBe(true)
    expect(off.length + def.length).toBeLessThanOrEqual(s.players.filter((p) => p.teamId === s.userFranchiseId).length)
  })

  it('names who kicks and punts, specialists or not', () => {
    const s = game(1890, 'canton-oh')
    const st = rosterRows(s, s.userFranchiseId, 'coach', 'st')
    expect(st.length).toBeGreaterThan(0)
    const duties = st.map((r) => r.duty).filter(Boolean)
    expect(duties.join(' ')).toMatch(/Kicks/)
    expect(duties.join(' ')).toMatch(/[Pp]unts/)
    // Only the men who do the jobs (Jeff, Dec 14): no specialists in 1890, so each is shown as the job with his position.
    expect(st.every((r) => r.duty)).toBe(true)
    expect(st.every((r) => /^(K|P|K\/P) \(.+\)$/.test(r.positionLabel))).toBe(true)
    const modern = game(2026, 'chicago-il')
    const mst = rosterRows(modern, modern.userFranchiseId, 'coach', 'st')
    expect(mst.find((r) => r.duty === 'Kicks')?.position).toBe('K')
    expect(mst.find((r) => r.duty === 'Punts')?.position).toBe('P')
    // Specialists only: no stand-ins when both jobs have one.
    expect(mst.every((r) => r.position === 'K' || r.position === 'P')).toBe(true)
  })
})
