import { describe, expect, it } from 'vitest'
import type { GameState, PendingDecision } from '@/types/game'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame } from '../testSupport'
import { acquisitionFor } from './contracts'
import { resolveTrade, tradeCtx, tradeValueOf } from './trades'
import { openBook } from './pricing'

// Trade sanity (Jeff, Dec 14).

const start = () =>
  createStaffedGame({ startYear: 1966, cityId: 'chicago-il', teamLocationName: 'X', leagueName: 'L', teamCount: 24, options: buildOptions('normal', getEra(1966)) }, 3)

describe('trades', () => {
  it('remembers a declined offer so its players are not offered again this year', () => {
    const s0 = start()
    const owner = s0.userFranchiseId
    const mine = s0.players.find((p) => p.teamId === owner)!
    const theirs = s0.players.find((p) => p.teamId && p.teamId !== owner)!
    const id = 'trade-test-in'
    const a = acquisitionFor(s0)
    const offer: PendingDecision = { id, kind: 'tradeOffer', mandatory: false, createdOn: s0.clock.date, refs: { source: 'incoming' } }
    const s: GameState = {
      ...s0,
      decisions: [...s0.decisions, offer],
      acquisition: { ...a, tradeOffers: { ...a.tradeOffers, [id]: [{ a: { teamId: theirs.teamId!, players: [theirs.id], picks: [] }, b: { teamId: owner, players: [mine.id], picks: [] } }] } },
    }
    const after = resolveTrade(s, id, null)
    expect(after.decisions.some((d) => d.id === id)).toBe(false)
    expect(acquisitionFor(after).declinedTrades).toEqual(expect.arrayContaining([mine.id, theirs.id]))
    // Nothing changed hands.
    expect(after.players.find((p) => p.id === mine.id)!.teamId).toBe(owner)
  })

  it("doesn't let a GM pay full price for a player he barely knows", () => {
    const s = start()
    const ctx = tradeCtx(s)
    const buyer = s.franchises.find((f) => f.id !== s.userFranchiseId)!.id
    const book = openBook(s, buyer, Infinity)
    const reference = ctx.pr.ctx.reference
    let checked = 0
    for (const p of s.players.filter((x) => x.teamId && x.teamId !== buyer).slice(0, 200)) {
      const trusted = tradeValueOf(s, ctx, book, p)
      const raw = book.values.get(p.id)!
      if (raw > reference) {
        expect(trusted).toBeLessThanOrEqual(raw)
        expect(trusted).toBeGreaterThanOrEqual(reference)
        checked++
      } else expect(trusted).toBe(raw)
    }
    expect(checked).toBeGreaterThan(0)
  })
})
