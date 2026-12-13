import { TAKEOVER_FAME } from '@/data/popularity'
import type { GameState } from '@/types/game'
import { SALARY } from '@/data/staff'
import type { Coach, Gm, Player } from '@/types/people'
import { createRng, type Rng } from '../../util/rng'
import { formConsensus, initialUncertainty, salaryDemand } from '../../staff/staff'
import { deepen, staffView } from '../../scouting/perception'
import { footballCapability } from './ratings'

// An established league's people at New Game (Into the Future §8). Founding generates everyone
// as for a start-up league; a takeover then gives them the careers they would already have had:
// seasons in the league from their age, Fame for the established stars, and franchises that know
// their own veterans well.

/** Age a player usually enters the league (modern draft age). */
const ENTRY_AGE = 22
/** Age staff usually take their first named job. */
const STAFF_ENTRY_AGE = 35

/** Seasons in the league from age, with a little variation; staff from their age too. */
export function seedCareers(s: GameState): GameState {
  const rng = createRng(s.rngState)
  const year = s.clock.leagueYear
  const seasonsFrom = (birthYear: number, entry: number) => Math.max(0, Math.round(year - birthYear - entry + rng.normal(0, 1)))
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, seasons: seasonsFrom(p.birthYear, ENTRY_AGE) })),
    coaches: s.coaches.map((c) => staffCareer(s, { ...c, seasons: seasonsFrom(c.birthYear, STAFF_ENTRY_AGE) }, rng)),
    gms: s.gms.map((g) => staffCareer(s, { ...g, seasons: seasonsFrom(g.birthYear, STAFF_ENTRY_AGE) }, rng)),
    rngState: rng.state(),
  }
}

/**
 * The career an established league's staff already have (General Management & Coaching §7,
 * §11): the industry knows them as well as their seasons allow; the employed have been in their
 * jobs a while, hired at what the industry thought of them then, and paid with the raises since.
 */
function staffCareer<T extends Coach | Gm>(s: GameState, p: T, rng: Rng): T {
  const year = s.clock.leagueYear
  const age = year - p.birthYear
  const consensus = formConsensus(p.ratings as Record<string, number>, initialUncertainty(age, p.seasons), rng)
  const role = 'role' in p ? p.role : p.teamId ? 'GM' : null
  if (!p.teamId || !role) return { ...p, consensus }
  const tenure = Math.min(p.seasons, Math.floor(rng.next() * 9))
  const atHire = formConsensus(p.ratings as Record<string, number>, initialUncertainty(age - tenure, p.seasons - tenure), rng)
  const hired = { ...p, consensus: atHire } as T
  let salary = salaryDemand(hired, role)
  for (let y = 1; y < tenure; y++) salary *= 1 + Math.min(SALARY.tenureCap, SALARY.tenurePerYear * y)
  return { ...p, consensus, consensusAtHire: atHire, roleSince: year - tenure, salary: Math.round(Math.max(salary, salaryDemand({ ...p, consensus } as T, role) * 0.9)) }
}

/** Fame for rostered players from where they rank, how long they've played and how visible their position is. */
export function seedFame(s: GameState): GameState {
  const F = TAKEOVER_FAME
  const rng = createRng(s.rngState)
  const rostered = s.players.filter((p) => p.teamId)
  const ranked = [...rostered].sort((a, b) => footballCapability(a) - footballCapability(b))
  const percentile = new Map(ranked.map((p, i) => [p.id, ranked.length > 1 ? i / (ranked.length - 1) : 0.5]))
  const fameOf = (p: Player) => {
    const pct = percentile.get(p.id)
    if (pct === undefined) return p.fame
    const service = Math.min(1, p.seasons / F.fullServiceSeasons)
    const seeded = F.top * pct ** F.curve * service * (F.visibility[p.position] ?? 0.5) + rng.normal(0, F.noiseSd)
    return Math.round(Math.min(95, Math.max(p.fame, seeded)))
  }
  return { ...s, players: s.players.map((p) => ({ ...p, fame: fameOf(p) })), rngState: rng.state() }
}

/** Scouting depth a franchise has on its own player after this many seasons (levels 0-4). */
export const veteranLevel = (seasons: number) => (seasons >= 3 ? 3 : seasons >= 1 ? 2 : 0)

/**
 * Each franchise's reports on its own veterans, deepened to what years of watching them would
 * give (Into the Future §8; the open item that founding perceptions start shallow). Staff views
 * are rebuilt from the deeper report. Run after the first Start of League Year made the views.
 */
export function seedVeteranScouting(s: GameState): GameState {
  const views = { ...s.scouting.views }
  for (const f of s.franchises) {
    const mine = { ...views[f.id] }
    for (const p of s.players) {
      if (p.teamId !== f.id) continue
      const v = mine[p.id]
      if (!v?.scout) continue
      let scout = v.scout
      for (let level = scout.level; level < veteranLevel(p.seasons); level++) scout = deepen(s, f.id, p, scout)
      if (scout === v.scout) continue
      mine[p.id] = {
        ...v,
        scout,
        // The coaches' own view doesn't read the scouts; the GM's does.
        ...(v.gm ? { gm: staffView(s, f.id, p, scout, 'gm', v.coach) } : {}),
      }
    }
    views[f.id] = mine
  }
  return { ...s, scouting: { ...s.scouting, views } }
}
