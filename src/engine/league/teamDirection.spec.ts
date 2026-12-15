import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { advance } from '../phases/advance'
import { canFill, hireFromShortlist } from '../staff/hiring'
import { staffSlots } from '../staff/view'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { confirmTeamDirection, raiseTeamDirection, teamDirectionOf } from './teamDirection'

const start = () =>
  raiseTeamDirection(
    createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 42),
  )
const gmJob = (s: ReturnType<typeof start>) => s.decisions.find((d) => d.kind === 'staffVacancy' && d.refs.role === 'GM')!

describe('team direction', () => {
  it('comes first and is raised once', () => {
    const s = start()
    expect(s.decisions[0]!.kind).toBe('teamDirection')
    expect(raiseTeamDirection(s)).toBe(s)
  })

  it('holds hiring and advancement until it is confirmed', () => {
    const s = start()
    const job = gmJob(s)
    const candidate = (job.refs.candidateIds as string[])[0]!
    expect(canFill(s, job)).toBe(false)
    expect(hireFromShortlist(s, job.id, candidate)).toBe(s)
    expect(staffSlots(s).every((x) => x.note === 'Set your Team Settings first.')).toBe(true)
    expect(advance(s, { kind: 'endOfPhase' }).state).toBe(s)

    const ready = confirmTeamDirection(s)
    expect(teamDirectionOf(ready)).toBeNull()
    expect(canFill(ready, gmJob(ready))).toBe(true)
    expect(gmJob(ready)).toEqual(job) // the shortlist itself doesn't change
    expect(gmJob(hireFromShortlist(ready, job.id, candidate))).toBeUndefined()
  })
})
