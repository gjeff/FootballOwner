import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame } from '../testSupport'
import { signPlayer } from '../acquisition/contracts'
import { rosterRows } from './rosterView'
import { rosterPreview } from './rosterPreview'

// The roster before and after a proposal (Jeff, Dec 28).

const s = createStaffedGame({ startYear: 1966, cityId: 'chicago-il', teamLocationName: 'X', leagueName: 'L', teamCount: 24, options: buildOptions('normal', getEra(1966)) }, 3)
const me = s.userFranchiseId
const backs = rosterRows(s, me, 'gm', 'off').filter((r) => r.position === 'RB')
const look = (p: Partial<Parameters<typeof rosterPreview>[2]>) => rosterPreview(s, me, { title: '', incoming: [], outgoing: [], ...p }, 'gm', 'off')

describe('roster preview', () => {
  it('moves the backup up when the starter leaves', () => {
    const p = look({ outgoing: [backs[0]!.id] })
    expect(p.before.find((r) => r.id === backs[0]!.id)).toMatchObject({ change: 'leaves', place: 'RB1', starter: true })
    expect(p.after.some((r) => r.id === backs[0]!.id)).toBe(false)
    expect(p.after.find((r) => r.id === backs[1]!.id)).toMatchObject({ change: 'starts', place: 'RB1', other: 'RB2', starter: true })
    expect(p.positions.map((x) => x.label)).toEqual(['RB'])
    expect(p.positions[0]!.after!).toBeLessThanOrEqual(p.positions[0]!.before!)
  })

  it('leaves other positions unmarked', () => {
    const p = look({ outgoing: [backs[0]!.id] })
    expect(p.after.filter((r) => r.change && r.position !== 'RB')).toEqual([])
  })

  it('shows a newcomer as he is seen today, not as his new coaches would find him', () => {
    const free = s.players.find((x) => !x.teamId && x.position === 'RB')!
    const p = look({ incoming: [free.id] })
    expect(p.after.find((r) => r.id === free.id)).toMatchObject({ change: 'joins' })
    const signed = signPlayer(s, free.id, me, { salary: 1, years: 1 }).scouting.views[me]![free.id]!
    const coach = rosterPreview(s, me, { title: '', incoming: [free.id], outgoing: [] }, 'coach', 'off').after.find((r) => r.id === free.id)!
    // What the coach would think is new information; the preview can't give it away.
    expect([coach.bars.pass, coach.bars.run]).not.toEqual([signed.coach!.pass, signed.coach!.run])
  })

  it('counts a renewal from the roster without him, and changes nothing in the game', () => {
    const before = JSON.stringify(s.players.map((x) => x.teamId))
    const p = look({ incoming: [backs[0]!.id], renewal: true })
    expect(p.before.some((r) => r.id === backs[0]!.id)).toBe(false)
    expect(p.after.find((r) => r.id === backs[0]!.id)!.change).toBe('joins')
    expect(JSON.stringify(s.players.map((x) => x.teamId))).toBe(before)
  })
})
