import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { TRADES } from '@/data/acquisition'
import type { GameState } from '@/types/game'
import { footballCapability } from '../league/universe/ratings'
import { buildOptions } from '../league/difficulty'
import { viewFor } from '../scouting/perception'
import { createStaffedGame } from '../testSupport'
import { asksFor, offersFor, takes } from './asking'
import { openBook, valueOf } from './pricing'
import { acceptDeal, exploreAcquiring } from './requests'
import { bestBid, tradeCtx, tradeNet } from './trades'

// Asking another club for its man (Jeff, Dec 30): a pile of ordinary players never buys a star,
// but a ruinous offer may.

const s: GameState = createStaffedGame({ startYear: 1966, cityId: 'chicago-il', teamLocationName: 'X', leagueName: 'L', teamCount: 24, options: buildOptions('normal', getEra(1966)) }, 5)
const me = s.userFranchiseId
const signed = s.players.filter((p) => p.teamId && p.contract && p.contract.endYear >= s.clock.leagueYear)
const ownView = (id: string) => openBook(s, id, Infinity)
const others = signed.filter((p) => p.teamId !== me).map((p) => ({ p, value: valueOf(s, ownView(p.teamId!), p) })).sort((a, b) => b.value - a.value)
const mine = signed.filter((p) => p.teamId === me).map((p) => ({ p, value: valueOf(s, ownView(me), p) })).sort((a, b) => b.value - a.value)
const give = (players: string[]) => ({ teamId: me, players, picks: [] })

describe('asking for a star', () => {
  const ctx = tradeCtx(s, mine.map((x) => x.p.id))
  const stars = others.slice(0, 8).map((x) => x.p)

  it('wants far more than he is worth', () => {
    for (const p of stars) expect(asksFor(s, ctx, p, me).premium).toBeGreaterThan(1.4)
    const plain = others[Math.floor(others.length * 0.6)]!.p
    expect(asksFor(s, ctx, plain, me).premium).toBeLessThan(asksFor(s, ctx, stars[0]!, me).premium)
  })

  it('never takes a pile of ordinary players for one', () => {
    const ordinary = mine.slice(Math.floor(mine.length / 3)).map((x) => x.p.id)
    for (const p of stars) for (const n of [2, 7, 12]) expect(takes(s, ctx, p, asksFor(s, ctx, p, me), give(ordinary.slice(0, n)))).toBe(false)
  })

  it('can be bought by an owner who will ruin his team for him', () => {
    // Give him a dozen more good players: now some of the stars are within reach, at a terrible price.
    const bait = others.slice(8, 20).map((x) => x.p.id)
    let rich: GameState = { ...s, players: s.players.map((p) => (bait.includes(p.id) ? { ...p, teamId: me } : p)) }
    const views = { ...rich.scouting.views[me] }
    for (const id of bait) views[id] = viewFor(rich, views, me, rich.players.find((p) => p.id === id)!, true)
    rich = { ...rich, scouting: { ...rich.scouting, views: { ...rich.scouting.views, [me]: views } } }
    const got = stars.map((p) => ({ before: offersFor(s, me, p), after: offersFor(rich, me, rich.players.find((x) => x.id === p.id)!) }))
    expect(got.filter((x) => x.after.offers.length).length).toBeGreaterThan(got.filter((x) => x.before.offers.length).length)
  })
})

describe('Explore Trade', () => {
  const asked = [0, 5, 20, 60, 120, 250, 400].map((i) => ({ p: others[i]!.p, r: exploreAcquiring(s, others[i]!.p.id) }))

  it('either offers trades the club takes, with an opinion from everyone, or says why not', () => {
    expect(asked.some((x) => x.r.deals.length)).toBe(true)
    for (const { r } of asked) {
      if (!r.deals.length) { expect(r.none).toBeTruthy(); continue }
      expect(r.deals.length).toBeLessThanOrEqual(TRADES.maxResults)
      for (const d of r.deals) expect(d.kind === 'trade' && d.voices!.map((v) => v.who)).toEqual(['coach', 'gm', 'scout'])
    }
    const first = asked.find((x) => x.r.deals.length)!
    const { state, ok } = acceptDeal(s, first.r.deals[0]!)
    expect(ok).toBe(true)
    expect(state.players.find((p) => p.id === first.p.id)!.teamId).toBe(me)
  })

  it('is no way to get rich: what goes is truly better, on the whole, than what comes', () => {
    let gain = 0
    let n = 0
    const above = (id: string) => Math.max(0, footballCapability(s.players.find((p) => p.id === id)!) - 50)
    for (const { r } of asked) for (const d of r.deals) {
      if (d.kind !== 'trade' || d.trade.a.picks.length) continue
      gain += above(d.trade.b.players[0]!) - d.trade.a.players.reduce((t, id) => t + above(id), 0)
      n++
    }
    if (n) expect(gain / n).toBeLessThan(6)
  })
})

describe('shopping a player around', () => {
  it('the partner still comes out ahead once it asks itself why he is for sale (Jeff, Dec 31)', () => {
    let checked = 0
    for (const { p } of mine.slice(0, 6)) {
      const ctx = tradeCtx(s, [p.id])
      for (const f of s.franchises) {
        if (f.id === me) continue
        const bid = bestBid(s, ctx, f.id, p.id)
        if (!bid) continue
        checked++
        // Its first impression can only be rosier than what it acts on.
        expect(tradeNet(s, ctx, f.id, bid.trade.a, bid.trade.b)).toBeGreaterThanOrEqual(bid.netA - 1e-9)
        expect(bid.netA).toBeGreaterThanOrEqual(TRADES.minimumGain)
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
})
