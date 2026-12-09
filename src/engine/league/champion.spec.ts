import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from './difficulty'
import { createNewGame } from './newGame'
import { recordStandInSeason } from './standinSeason'

const start = (seed: number) =>
  createNewGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const withFormat = (s: GameState, format: string): GameState => ({ ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, CHAMPIONSHIP_FORMAT: format } } })
const discovered = (s: GameState, ...ids: string[]): GameState => ({
  ...s,
  events: { ...s.events, completed: { ...s.events.completed, ...Object.fromEntries(ids.map((id) => [id, {} as never])) } },
})
const pct = (r: { wins: number; losses: number }) => r.wins / Math.max(1, r.wins + r.losses)

describe('crowning the champion', () => {
  it('is the best record with no championship game, and is announced', () => {
    const s = recordStandInSeason(start(1))
    const champ = s.franchises.find((f) => f.seasons.at(-1)!.champion)!
    expect(Math.max(...s.franchises.map((f) => pct(f.seasons.at(-1)!)))).toBe(pct(champ.seasons.at(-1)!))
    expect(s.champions.at(-1)!.franchiseId).toBe(champ.id)
    expect(s.events.news.some((n) => /Champion/.test(n.headline))).toBe(true)
  })

  it('comes from the top two with a championship game', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = recordStandInSeason(withFormat(discovered(start(seed), 'CHAMPIONSHIP'), 'Championship Game'))
      const ranked = [...s.franchises].sort((a, b) => pct(b.seasons.at(-1)!) - pct(a.seasons.at(-1)!))
      const cutoff = pct(ranked[1]!.seasons.at(-1)!)
      const champ = s.franchises.find((f) => f.seasons.at(-1)!.champion)!
      expect(pct(champ.seasons.at(-1)!)).toBeGreaterThanOrEqual(cutoff)
    }
  })

  it('comes from the playoff qualifiers with a tournament', () => {
    let lowerSeedWon = false
    for (let seed = 1; seed <= 12; seed++) {
      const s = recordStandInSeason(withFormat(discovered(start(seed), 'CHAMPIONSHIP', 'PLAYOFF_TOURNAMENT_DISCOVERY'), 'Playoff Tournament'))
      const ranked = [...s.franchises].sort((a, b) => pct(b.seasons.at(-1)!) - pct(a.seasons.at(-1)!))
      const champ = s.franchises.find((f) => f.seasons.at(-1)!.champion)!
      expect(pct(champ.seasons.at(-1)!)).toBeGreaterThanOrEqual(pct(ranked[3]!.seasons.at(-1)!))
      if (pct(champ.seasons.at(-1)!) < pct(ranked[0]!.seasons.at(-1)!)) lowerSeedWon = true
    }
    expect(lowerSeedWon).toBe(true)
  })
})
