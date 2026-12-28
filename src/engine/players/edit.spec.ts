import { describe, expect, it } from 'vitest'
import { NAME_CHANGE_STORIES, NAME_LENGTH } from '@/data/playerNames'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { editPlayer } from './edit'

// Edit Player (Jeff, Dec 28).

const s = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 5)
const p = s.players[0]!

describe('editing a player', () => {
  it('renames him everywhere he is looked up, keeps who he is, and makes the news', () => {
    const { state, story } = editPlayer(s, p.id, { firstName: ' Test  ', lastName: 'Van  Player', look: {} })
    const now = state.players.find((x) => x.id === p.id)!
    expect(now).toEqual({ ...p, firstName: 'Test', lastName: 'Van Player' })
    expect(state.events.news[0]).toBe(story)
    expect(story!.headline + story!.description).toContain('Van Player')
    expect(story!.headline + story!.description).not.toMatch(/[{}]/)
  })

  it('keeps names short enough for the screens, and never blank', () => {
    const { state } = editPlayer(s, p.id, { firstName: 'x'.repeat(40), lastName: '   ', look: {} })
    const now = state.players.find((x) => x.id === p.id)!
    expect(now.firstName).toHaveLength(NAME_LENGTH.first)
    expect(now.lastName).toBe(p.lastName)
  })

  it('says nothing when only the picture changes', () => {
    const { state, story } = editPlayer(s, p.id, { firstName: p.firstName, lastName: p.lastName, look: { face: 2 } })
    expect(story).toBeNull()
    expect(state.events.news).toBe(s.events.news)
    expect(state.players.find((x) => x.id === p.id)!.look).toEqual({ face: 2 })
  })

  it('has several stories, all with known blanks', () => {
    expect(NAME_CHANGE_STORIES.length).toBeGreaterThanOrEqual(5)
    for (const x of NAME_CHANGE_STORIES) for (const m of (x.headline + x.body).matchAll(/\{(\w+)\}/g)) expect(['old', 'new', 'oldLast', 'newLast', 'team', 'pos']).toContain(m[1])
  })
})
