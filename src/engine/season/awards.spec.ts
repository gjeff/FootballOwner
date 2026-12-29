import { beforeAll, describe, expect, it } from 'vitest'
import { AWARD_FAME } from '@/data/awards'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame, nextPhase, resolveDecisions, SUPPORTED } from '../testSupport'
import { chooseAwards, giveAwards, honorsOf } from './awards'
import { fameGain, seasonMonths } from './playerOfMonth'

// Two-way football first (1890), then the same season read under two platoons.

const era = getEra(1890)
const step = (s: GameState) => resolveDecisions(nextPhase(s, SUPPORTED))

describe('monthly and season honors', () => {
  let regular: GameState
  let end: GameState
  beforeAll(() => {
    let s = createStaffedGame({ startYear: 1890, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, options: buildOptions('normal', era) }, 2)
    while (s.clock.phase !== 'RegularSeason') s = step(s)
    regular = s
    while (s.clock.phase !== 'EndOfLeagueYear') s = step(s)
    end = s
  })

  it('covers every week with months of at least two, and names one league player for each', () => {
    const months = seasonMonths(regular)
    const weeks = regular.yearPlan!.weeks.filter((w) => w.phase === 'RegularSeason').length
    expect(months.flatMap((m) => m.weeks)).toEqual(Array.from({ length: weeks }, (_, i) => i + 1))
    if (months.length > 1) expect(months.every((m) => m.weeks.length >= 2)).toBe(true)
    const news = end.events.news.filter((n) => n.kind === 'PLAYER_OF_MONTH_LEAGUE')
    expect(news).toHaveLength(months.length)
    // Told on the month's last game day, and of other teams only the league's man.
    expect(news.every((n) => months.some((m) => regular.yearPlan!.weeks.filter((w) => w.phase === 'RegularSeason')[m.weeks.at(-1)! - 1]!.date === n.date))).toBe(true)
    expect(end.events.news.filter((n) => n.kind === 'PLAYER_OF_MONTH_TEAM').every((n) => n.teamId === end.userFranchiseId)).toBe(true)
  })

  it('gives two-way football one of each, once', () => {
    const a = end.awards!.at(-1)!
    expect(a.year).toBe(1890)
    expect(a.twoWay).toBe(true)
    for (const id of ['mvp', 'poy', 'hc', 'man'] as const) expect(a.winners[id]).toBeDefined()
    for (const id of ['opoy', 'dpoy', 'stpoy', 'oroy', 'droy', 'comeback'] as const) expect(a.winners[id]).toBeUndefined()
    expect(a.first).toHaveLength(11)
    expect(new Set([...a.first, ...a.second].map((p) => p.id)).size).toBe(a.first.length + a.second.length)
    for (const w of [...Object.values(a.winners), ...a.first, ...a.second]) expect(w.text).toMatch(/[.!?"]$/)
    expect(giveAwards(end)).toBe(end)
  })

  it('makes the winners better known, the MVP most', () => {
    const before = { ...end, awards: undefined }
    const after = giveAwards(before)
    const a = after.awards![0]!
    const fame = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.fame
    const mvp = a.winners.mvp!.id
    expect(fame(after, mvp)).toBeGreaterThanOrEqual(fameGain(fame(before, mvp), AWARD_FAME.awards.mvp!))
    const named = new Set([...Object.values(a.winners), ...a.first, ...a.second].map((w) => w.id))
    for (const p of after.players) if (!named.has(p.id)) expect(p.fame).toBe(fame(before, p.id))
    expect(fameGain(AWARD_FAME.ceiling, 12)).toBe(AWARD_FAME.ceiling)
    expect(honorsOf(after, mvp)[0]).toEqual({ title: 'Most Valuable Player', years: [1890] })
  })

  it('Man of the Year follows the good news, and no one wins it twice', () => {
    const p = end.players.filter((x) => x.teamId && Object.keys(end.season!.players[x.id]?.regular ?? {}).length).sort((a, b) => a.character - b.character)[0]!
    const s: GameState = { ...end, awards: undefined, events: { ...end.events, deeds: { [p.id]: { points: 400, best: 80, headline: 'He Helped' } } } }
    const first = giveAwards(s)
    expect(first.awards![0]!.winners.man).toMatchObject({ id: p.id, text: 'In the news this year: "He Helped."' })
    expect(first.events.deeds).toBeUndefined()
    const won = { ...s, awards: [{ ...first.awards![0]!, year: 1889 }] }
    expect(chooseAwards(won)!.winners.man!.id).not.toBe(p.id)
    // Why they won is only kept for the latest season.
    expect(giveAwards(won).awards![0]!.first[0]!.text).toBeUndefined()
  })

  it('the comeback goes to a man who was good, then wasn’t, then was again', () => {
    const p = end.players.find((x) => x.id === end.awards![0]!.first.find((q) => q.slot === 'RB')!.id)!
    const good = end.season!.players[p.id]!.regular
    const history = (year: number, regular: typeof good) => ({ year, teamId: p.teamId!, regular, post: {} })
    const league = [1888, 1889].map((year) => ({ ...end.season!.league, year }))
    const others = Object.fromEntries(Object.entries(end.season!.players).map(([id, l]) => [id, [history(1888, l.regular), history(1889, l.regular)]]))
    const veteran = { ...end, players: end.players.map((x) => ({ ...x, entryYear: 1880 })) }
    const s: GameState = { ...veteran, stats: { league, players: { ...others, [p.id]: [history(1888, good), history(1889, { gp: 1 })] } } }
    const c = chooseAwards(s)!.winners.comeback!
    expect(c.id).toBe(p.id)
    expect(c.text).toMatch(/^Played only 1 game in 1889\./)
    // Never good before: a breakout, not a comeback.
    expect(chooseAwards({ ...s, stats: { league, players: { ...others, [p.id]: [history(1888, { gp: 1 }), history(1889, { gp: 1 })] } } })!.winners.comeback).toBeUndefined()
  })

  it('two platoons: an award for each side, skill players for the offense, and a full All-Pro team', () => {
    const sides = ['DL', 'EDGE', 'LB', 'DB', 'WR', 'QB', 'RB', 'TE', 'OL', 'OL', 'OL'] as const
    let i = 0
    const s: GameState = {
      ...end, awards: undefined,
      players: end.players.map((p) => (p.teamId ? { ...p, position: sides[i++ % sides.length]!, secondaryPosition: null } : p)),
      rules: { ...end.rules, enacted: { ...end.rules.enacted, SUBSTITUTION_RULE: 'Unlimited' } },
    }
    const a = chooseAwards(s)!
    expect(a.twoWay).toBeUndefined()
    expect(a.winners.poy).toBeUndefined()
    for (const id of ['mvp', 'opoy'] as const) expect(['QB', 'RB', 'WR', 'TE']).toContain(a.winners[id]!.position)
    expect(['DL', 'EDGE', 'LB', 'DB']).toContain(a.winners.dpoy!.position)
    expect(new Set(a.first.map((p) => p.slot)).size).toBeGreaterThan(8)
  })
})
