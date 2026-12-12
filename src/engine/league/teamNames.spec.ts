import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { cityAbbreviation, cleanAbbreviation, uniqueAbbreviation } from './teamNames'

describe('team abbreviations', () => {
  it('defaults from the city', () => {
    expect(cityAbbreviation({ name: 'Cleveland' })).toBe('CLE')
    expect(cityAbbreviation({ name: 'Los Angeles' })).toBe('LA')
    expect(cityAbbreviation({ name: 'Salt Lake City' })).toBe('SLC')
    expect(cityAbbreviation({ name: 'Jacksonville', abbr: 'JAX' })).toBe('JAX')
    expect(cleanAbbreviation('n.y-g4x')).toBe('NYG')
  })

  it('a second team in a city adds its mascot initial, then a number', () => {
    const la = { name: 'Los Angeles' }
    expect(uniqueAbbreviation(la, 'Rams', [])).toBe('LA')
    expect(uniqueAbbreviation(la, 'Chargers', ['LA'])).toBe('LAC')
    expect(uniqueAbbreviation(la, 'Chargers', ['LA', 'LAC'])).toBe('LA2')
  })

  it('every franchise in a new league gets a unique one, the owner keeping his choice', () => {
    const s = createNewGame(
      { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', abbreviation: 'akr', leagueName: 'L', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
      3,
    )
    const codes = s.franchises.map((f) => f.abbreviation)
    expect(new Set(codes).size).toBe(codes.length)
    expect(s.franchises.find((f) => f.id === s.userFranchiseId)!.abbreviation).toBe('AKR')
    for (const c of codes) expect(c).toMatch(/^[A-Z]{2}[A-Z0-9]?$/)
  })
})
