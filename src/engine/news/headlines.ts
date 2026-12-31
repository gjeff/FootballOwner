import { getCity } from '@/data/cities'
import { injuryPhrase, weeksOut } from '../players/injuries'
import type { GameState } from '@/types/game'
import type { GameBox, ScheduledGame, SeasonState } from '@/types/season'
import type { ReviewHeadline } from '@/types/review'
import { daysBetween } from '../calendar/dates'
import { weeksIn } from '../calendar/plan'
import { rankContext, rankTeams } from '../season/standings'
import { teamFullName } from '../league/teamNames'
import type { GameResult, StatLine } from '../sim/types'
import { gameEnjoyment } from '../world/enjoyment'

// The week's headlines (Jeff, Dec 15), written from the games just played: the owner's game
// first, then the biggest stories elsewhere. Each candidate is scored; the scores and cutoffs
// are PROVISIONAL. Everything here only reads the season.

/** Scores: how big a story of each kind is, before what makes this one bigger. */
const SIZE = {
  champion: 200, knockedOut: 70, firstLoss: 90, showdown: 78, upset: 70, unbeaten: 52, firstWin: 60, winless: 42,
  streak: 48, comeback: 58, rout: 44, bigGame: 60, touchdowns: 56, injury: 66, crowd: 40, thriller: 46,
}
const CUTOFF = {
  /** Games before a perfect or winless record is a story. */
  recordGames: 3,
  streak: 4,
  rout: 35,
  comeback: 14,
  upsetWp: 0.25,
  touchdowns: 4,
  /** Weeks before "the most this season" means anything. */
  seasonHighWeeks: 3,
  injuryDays: 42,
  thriller: 0.4,
}

interface Rec { w: number; l: number; t: number }
const games = (r: Rec) => r.w + r.l + r.t
const pct = (r: Rec) => (games(r) ? (r.w + r.t / 2) / games(r) : 0.5)
const recText = (r: Rec) => (r.t ? `${r.w}-${r.l}-${r.t}` : `${r.w}-${r.l}`)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const word = (n: number) => WORDS[n] ?? String(n)

export interface WeekGame {
  g: ScheduledGame
  r: GameResult
  box: GameBox
}

/** The season whose latest Game Week was just played, and its games. */
export function weekGames(s: GameState): { season: SeasonState; list: WeekGame[] } | null {
  const season = s.season
  if (!season?.lastWeek) return null
  const list = season.lastWeek.results.flatMap((r) => {
    const g = season.games.find((x) => x.id === r.gameId)
    const box = season.box[r.gameId]
    return g && box ? [{ g, r, box }] : []
  })
  return { season, list }
}

const record = (season: SeasonState, id: string): Rec => {
  const t = season.standings[id]
  return { w: t?.wins ?? 0, l: t?.losses ?? 0, t: t?.ties ?? 0 }
}

/**
 * The week's games for the scoreboard: the owner's first, then by how much they mattered (both
 * teams' records, most of all the weaker one's, so two contenders rank above a mismatch), with
 * how good the game was to break near-ties. The league's game importance is the same for every
 * game in a week, so it can't order them.
 */
export function rankedGames(s: GameState): WeekGame[] {
  const week = weekGames(s)
  if (!week) return []
  const mine = (x: WeekGame) => x.g.homeId === s.userFranchiseId || x.g.awayId === s.userFranchiseId
  const score = (x: WeekGame) => {
    const [a, b] = [pct(record(week.season, x.g.homeId)), pct(record(week.season, x.g.awayId))]
    return a + b + Math.min(a, b) + 0.15 * Math.max(-1, Math.min(1, gameEnjoyment(x.r)))
  }
  return [...week.list].sort((a, b) => Number(mine(b)) - Number(mine(a)) || score(b) - score(a))
}

// ---- Names ----

function namer(s: GameState) {
  const all = [...s.franchises, ...(s.foldedFranchises ?? [])]
  const by = new Map(all.map((f) => [f.id, f]))
  const cities = new Map<string, number>()
  for (const f of s.franchises) cities.set(f.name, (cities.get(f.name) ?? 0) + 1)
  return {
    full: (id: string) => (by.has(id) ? teamFullName(by.get(id)!) : 'Unknown'),
    /** "Canton", or the full name when the city has two clubs. */
    city: (id: string) => {
      const f = by.get(id)
      if (!f) return 'Unknown'
      return (cities.get(f.name) ?? 0) > 1 ? teamFullName(f) : f.name || getCity(f.cityId).name
    },
    /** A city wins; a club named in full win. */
    verb: (id: string, one: string, many: string) => ((cities.get(by.get(id)?.name ?? '') ?? 0) > 1 ? many : one),
    mascot: (id: string) => by.get(id)?.mascot || by.get(id)?.name || 'Unknown',
  }
}

// ---- Performances ----

type Yards = 'rushYds' | 'recYds' | 'passYds'
const PERFORMANCE: Record<Yards, { verb: string; title: string; td: 'rushTd' | 'recTd' | 'passTd'; typical: number; min: number }> = {
  rushYds: { verb: 'ran for', title: 'Runs for', td: 'rushTd', typical: 100, min: 60 },
  recYds: { verb: 'caught passes for', title: 'Catches Passes for', td: 'recTd', typical: 110, min: 60 },
  passYds: { verb: 'threw for', title: 'Throws for', td: 'passTd', typical: 250, min: 120 },
}
const YARDS = Object.keys(PERFORMANCE) as Yards[]

function performance(line: StatLine, kind: Yards): string {
  const p = PERFORMANCE[kind]
  const td = line[p.td] ?? 0
  return `${p.verb} ${line[kind]} yards${td ? ` and ${td === 1 ? 'a touchdown' : `${word(td)} touchdowns`}` : ''}`
}

/** One team's best day with the ball, if anyone had one worth a mention. */
function bestLine(r: GameResult, side: 0 | 1): { id: string; kind: Yards; line: StatLine } | null {
  const teamId = side === 0 ? r.homeId : r.awayId
  const team = new Set(r.condition.filter((c) => c.teamId === teamId).map((c) => c.playerId))
  let best: { id: string; kind: Yards; line: StatLine; v: number } | null = null
  for (const [id, line] of Object.entries(r.playerStats)) {
    if (!team.has(id)) continue
    for (const kind of YARDS) {
      const p = PERFORMANCE[kind]
      const yards = line[kind] ?? 0
      const v = yards / p.typical + 0.25 * (line[p.td] ?? 0)
      if (yards >= p.min && v > (best?.v ?? 0)) best = { id, kind, line, v }
    }
  }
  return best
}

// ---- The owner's game ----

const pickBy = <T>(list: T[], key: string): T => list[[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length]!

export function ownHeadline(s: GameState): ReviewHeadline | null {
  const week = weekGames(s)
  const me = s.userFranchiseId
  const x = week?.list.find((y) => y.g.homeId === me || y.g.awayId === me)
  if (!week || !x) return null
  const n = namer(s)
  const side = x.g.homeId === me ? 0 : 1
  const opp = side === 0 ? x.g.awayId : x.g.homeId
  const us = x.r.score[side]
  const them = x.r.score[1 - side]!
  const [we, they] = [n.mascot(me), n.city(opp)]
  const score = `${Math.max(us, them)}-${Math.min(us, them)}`
  const margin = Math.abs(us - them)
  const won = us > them
  const title = x.g.phase === 'Championship'
  const choices =
    us === them ? [`${we} and ${they} Play to a ${score} Tie`]
    : title ? [won ? `${we} Are Champions!` : `${we} Lose the Championship Game, ${score}`]
    : won
      ? x.r.overtimePeriods ? [`${we} Beat ${they} in Overtime, ${score}`]
      : x.r.enjoyment.drama.comeback >= CUTOFF.comeback ? [`${we} Rally to Beat ${they}, ${score}`, `${we} Come from Behind to Beat ${they}, ${score}`]
      : margin >= 28 ? [`${we} Rout ${they}, ${score}`, `${we} Overwhelm ${they}, ${score}`]
      : margin <= 3 ? [`${we} Edge ${they}, ${score}`, `${we} Slip Past ${they}, ${score}`]
      : them === 0 ? [`${we} Shut Out ${they}, ${score}`, `${we} Blank ${they}, ${score}`]
      : [`${we} Beat ${they}, ${score}`, `${we} Top ${they}, ${score}`, `${we} Handle ${they}, ${score}`]
      : x.r.overtimePeriods ? [`${we} Fall to ${they} in Overtime, ${score}`]
      : x.r.enjoyment.drama.comeback >= CUTOFF.comeback ? [`${we} Let Lead Slip Away Against ${they}, ${score}`]
      : margin >= 28 ? [`${we} Routed by ${they}, ${score}`, `${we} No Match for ${they}, ${score}`]
      : margin <= 3 ? [`${we} Fall Just Short Against ${they}, ${score}`, `${they} ${n.verb(opp, 'Edges', 'Edge')} ${we}, ${score}`]
      : us === 0 ? [`${we} Shut Out by ${they}, ${score}`]
      : [`${we} Fall to ${they}, ${score}`, `${we} Lose to ${they}, ${score}`]

  // The winner's best player, then where it leaves the club.
  const star = bestLine(x.r, (won || us === them ? side : 1 - side) as 0 | 1)
  const who = star && playerName(s, star.id)
  const rec = record(week.season, me)
  const regular = x.g.phase === 'RegularSeason'
  const city = n.city(me)
  const outcome =
    title ? (won ? `${city} won the championship` : `${city} came up one game short`)
    : x.g.phase === 'Playoffs' ? (won ? `${city} moved on` : `${city} was knocked out of the playoffs`)
    : !regular ? null
    : us === them ? `${city} moved to ${recText(rec)}`
    : `${city} ${won ? 'improved' : 'fell'} to ${recText(rec)}`
  const perf = star && who ? `${who} ${performance(star.line, star.kind)}` : null
  const first = perf && outcome ? `${perf} as ${outcome}.` : perf ? `${perf}.` : outcome ? `${outcome}.` : ''
  return { headline: pickBy(choices, x.g.id), text: [first, regular ? nextUp(s, week.season, me, n) : ''].filter(Boolean).join(' ') || undefined, gameId: x.g.id }
}

function nextUp(s: GameState, season: SeasonState, me: string, n: ReturnType<typeof namer>): string {
  const next = season.games
    .filter((g) => !g.played && g.phase === 'RegularSeason' && (g.homeId === me || g.awayId === me))
    .sort((a, b) => a.week - b.week)[0]
  if (!next) return ''
  const opp = next.homeId === me ? next.awayId : next.homeId
  const r = record(season, opp)
  const perfect = games(r) >= CUTOFF.recordGames
  const tag = perfect && !r.l && !r.t ? 'Unbeaten ' : perfect && !r.w && !r.t ? 'Winless ' : ''
  return `${tag}${n.city(opp)} (${recText(r)}) ${n.verb(opp, 'is', 'are')} next.`
}

const playerName = (s: GameState, id: string): string | null => {
  const p = s.players.find((x) => x.id === id) ?? s.retired.find((x) => x.id === id)
  return p ? `${p.firstName} ${p.lastName}` : null
}

// ---- Everyone else ----

interface Candidate extends ReviewHeadline {
  size: number
  /** One story of a kind per review. */
  kind: string
  /** The storyline, which waits before it runs again. */
  key: string
}

/** A team's run of wins or losses through this week (ties end it). Positive: wins. */
function streak(season: SeasonState, id: string): number {
  const played = season.games.filter((g) => g.played && g.phase === 'RegularSeason' && (g.homeId === id || g.awayId === id)).sort((a, b) => b.week - a.week)
  let n = 0
  for (const g of played) {
    const box = season.box[g.id]
    if (!box) break
    const d = (box.score[0] - box.score[1]) * (g.homeId === id ? 1 : -1)
    if (d === 0 || (n && Math.sign(d) !== Math.sign(n))) break
    n += Math.sign(d)
  }
  return n
}

/**
 * The biggest stories of the week outside the owner's game, biggest first: one per game and per
 * kind. `told` are storylines that ran lately. `unbeaten` etc. come from records, so the same
 * team isn't the story every week.
 */
export function leagueHeadlines(s: GameState, limit: number, told: Record<string, number>): { headlines: ReviewHeadline[]; keys: string[] } {
  const week = weekGames(s)
  if (!week) return { headlines: [], keys: [] }
  const { season } = week
  const n = namer(s)
  const out: Candidate[] = []
  const me = s.userFranchiseId
  const regular = week.list[0]?.g.phase === 'RegularSeason'
  const weekNo = week.list[0]?.g.week ?? 0
  const preseason = week.list[0]?.g.phase === 'Preseason'
  const earlier = season.games.filter((g) => g.played && g.phase === 'RegularSeason' && g.week < weekNo)
  const bestBefore = (kind: Yards) => earlier.reduce((m, g) => Math.max(m, ...Object.values(season.box[g.id]?.players ?? {}).map((l) => l[kind] ?? 0)), 0)
  const highs = regular && weekNo > CUTOFF.seasonHighWeeks ? { rushYds: bestBefore('rushYds'), recYds: bestBefore('recYds'), passYds: bestBefore('passYds') } : null
  const crowdBefore = earlier.reduce((m, g) => Math.max(m, season.box[g.id]?.attendance ?? 0), 0)

  for (const { g, r, box } of week.list) {
    const own = g.homeId === me || g.awayId === me
    const add = (kind: string, team: string, size: number, headline: string, text: string) => {
      if (!own) out.push({ kind, key: `${kind}:${team}`, size, headline, text, gameId: g.id })
    }
    const score = `${Math.max(...r.score)}-${Math.min(...r.score)}`
    const win = r.winner === null ? null : r.winner === 0 ? g.homeId : g.awayId
    const lose = win === null ? null : win === g.homeId ? g.awayId : g.homeId
    const star = r.winner === null ? null : bestLine(r, r.winner)
    const starName = star && playerName(s, star.id)
    const starText = star && starName ? `${starName} ${performance(star.line, star.kind)}.` : ''

    if (win && lose && !regular && !preseason) {
      if (g.phase === 'Championship') add('champion', win, SIZE.champion, `${n.full(win)} Win the Championship`, `They beat ${n.city(lose)} ${score}. ${starText}`.trim())
      else add('knockedOut', win, SIZE.knockedOut + (1 - r.enjoyment.drama.winnerPregameWp) * 20, `${n.city(win)} ${n.verb(win, 'Knocks Out', 'Knock Out')} ${n.city(lose)}, ${score}`, starText || `The ${n.mascot(win)} move on.`)
    }
    if (win && lose && regular) {
      const [w, l] = [record(season, win), record(season, lose)]
      const wBefore: Rec = { ...w, w: w.w - 1 }
      const lBefore: Rec = { ...l, l: l.l - 1 }
      const enough = CUTOFF.recordGames
      if (!lBefore.l && !lBefore.t && lBefore.w >= enough)
        add('firstLoss', lose, SIZE.firstLoss + 2 * lBefore.w, `${n.city(win)} ${n.verb(win, 'Hands', 'Hand')} ${n.city(lose)} ${n.verb(lose, 'Its', 'Their')} First Loss`, `The ${n.mascot(win)} won ${score}. ${n.city(lose)} had won ${n.verb(lose, 'its', 'their')} first ${word(lBefore.w)}.`)
      if (!wBefore.w && !wBefore.t && wBefore.l >= enough)
        add('firstWin', win, SIZE.firstWin + 2 * wBefore.l, `${n.city(win)} ${n.verb(win, 'Wins at Last', 'Win at Last')}`, `After ${word(wBefore.l)} straight losses, the ${n.mascot(win)} beat ${n.city(lose)} ${score}.`)
      if (games(wBefore) >= enough && pct(wBefore) >= 0.75 && pct(lBefore) >= 0.75)
        add('showdown', win, SIZE.showdown, `${n.city(win)} ${n.verb(win, 'Wins Showdown', 'Win Showdown')} with ${n.city(lose)}, ${score}`, `${n.city(win)} ${n.verb(win, 'is', 'are')} now ${recText(w)}, ${n.city(lose)} ${recText(l)}.${starText ? ` ${starText}` : ''}`)
      if (!w.l && !w.t && w.w > enough)
        add('unbeaten', win, SIZE.unbeaten + 2 * w.w, `${n.city(win)} ${n.verb(win, 'Stays Perfect', 'Stay Perfect')} at ${recText(w)}`, `The ${n.mascot(win)} beat ${n.city(lose)} ${score}.${starText ? ` ${starText}` : ''}`)
      if (!l.w && !l.t && l.l > enough) {
        const scored = season.standings[lose]?.pointsFor ?? 0
        add('winless', lose, SIZE.winless + l.l, `${n.city(lose)} Still Winless at ${recText(l)}`, `${n.city(win)} won ${score}. The ${n.mascot(lose)} have scored ${scored} point${scored === 1 ? '' : 's'} all season.`)
      }
      const run = streak(season, win)
      if (run >= CUTOFF.streak && (w.l || w.t)) add('streak', win, SIZE.streak + run, `${n.city(win)} ${n.verb(win, 'Makes It', 'Make It')} ${cap(word(run))} Straight`, `The ${n.mascot(win)} beat ${n.city(lose)} ${score} and are ${recText(w)}.`)
      const skid = -streak(season, lose)
      if (skid >= CUTOFF.streak && (l.w || l.t)) add('streak', lose, SIZE.streak - 4 + skid, `${n.city(lose)} ${n.verb(lose, 'Drops', 'Drop')} ${cap(word(skid))} in a Row`, `${n.city(win)} won ${score}. The ${n.mascot(lose)} are ${recText(l)}.`)
      if (weekNo > CUTOFF.seasonHighWeeks && box.attendance > crowdBefore)
        add('crowd', g.homeId, SIZE.crowd, `${box.attendance.toLocaleString('en-US')} Turn Out in ${n.city(g.homeId)}`, `It was the season's biggest crowd. ${n.city(win)} won ${score}.`)
    }
    if (win && lose && !preseason) {
      const wp = r.enjoyment.drama.winnerPregameWp
      if (wp < CUTOFF.upsetWp) add('upset', win, SIZE.upset + (CUTOFF.upsetWp - wp) * 100, `${n.full(win)} Stun ${n.city(lose)}`, `Few gave them much chance, but they won ${score}.${starText ? ` ${starText}` : ''}`)
      const back = r.enjoyment.drama.comeback
      if (back >= CUTOFF.comeback) add('comeback', win, SIZE.comeback + back - CUTOFF.comeback, `${n.full(win)} Erase ${back}-Point Deficit`, `They came all the way back to beat ${n.city(lose)} ${score}.`)
      const margin = Math.abs(r.score[0] - r.score[1])
      if (margin >= CUTOFF.rout) add('rout', win, SIZE.rout + (margin - CUTOFF.rout) * 0.8, `${n.full(win)} Crush ${n.city(lose)}, ${score}`, starText || `It was over early.`)
      // The best game of the week, when it truly came down to the end.
      if (gameEnjoyment(r) >= CUTOFF.thriller && (margin <= 3 || r.overtimePeriods)) {
        const [w1, w2] = [n.verb(win, 'Nips', 'Nip'), n.verb(win, 'Outlasts', 'Outlast')]
        const title = r.overtimePeriods
          ? `${n.city(win)} ${w2} ${n.city(lose)} in Overtime, ${score}`
          : pickBy([`${n.city(win)} ${w1} ${n.city(lose)}, ${score}`, `${n.city(win)} ${w2} ${n.city(lose)} in a Thriller, ${score}`, `${n.city(win)} ${n.verb(win, 'Survives', 'Survive')} ${n.city(lose)}, ${score}`], g.id)
        const leads = r.enjoyment.drama.leadChanges
        add('thriller', 'any', SIZE.thriller + 10 * gameEnjoyment(r), title, `${leads > 1 ? `The lead changed hands ${word(leads)} times. ` : ''}${starText}`.trim())
      }
    }
    if (preseason) continue
    // Big days, judged against this season so they mean the same in any era.
    const teamOf = new Map(r.condition.map((c) => [c.playerId, c.teamId]))
    for (const [id, line] of Object.entries(r.playerStats)) {
      const name = playerName(s, id)
      const team = teamOf.get(id)
      if (!name || !team) continue
      const against = team === g.homeId ? g.awayId : g.homeId
      for (const kind of YARDS) {
        if (highs && (line[kind] ?? 0) > highs[kind] && (line[kind] ?? 0) >= PERFORMANCE[kind].min)
          add('bigGame', id, SIZE.bigGame + 20 * ((line[kind] ?? 0) / Math.max(1, highs[kind]) - 1) - (kind === 'passYds' ? 4 : 0), `${name} ${PERFORMANCE[kind].title} ${line[kind]} Yards`, `The ${n.city(team)} star's day against ${n.city(against)} is the best of the season so far.`)
      }
      const td = (line.rushTd ?? 0) + (line.recTd ?? 0)
      if (td >= CUTOFF.touchdowns) add('touchdowns', id, SIZE.touchdowns + 5 * (td - CUTOFF.touchdowns), `${name} Scores ${cap(word(td))} Touchdowns`, `${n.city(team)} ${team === win ? 'beat' : team === lose ? 'lost to' : 'tied'} ${n.city(against)} ${score}.`)
    }
    // A leading player lost for a long time.
    if (regular) {
      for (const inj of r.injuries) {
        if (inj.catastrophic || inj.days < CUTOFF.injuryDays) continue
        const name = playerName(s, inj.playerId)
        const rank = name ? leaderRank(season, inj.playerId, s.franchises.length) : null
        if (!name || rank === null) continue
        const lastWeek = weeksIn(s.yearPlan!, 'RegularSeason').at(-1)
        const done = !!lastWeek && daysBetween(g.date, lastWeek.date) <= inj.days
        const how = injuryPhrase(inj.playerId, g.date, inj.days, s.players.find((p) => p.id === inj.playerId)?.position)
        add('injury', inj.playerId, SIZE.injury - 3 * rank, `${n.city(inj.teamId)} ${n.verb(inj.teamId, 'Loses', 'Lose')} ${name}${done ? ' for the Season' : ''}`, done ? `He was among the league's leaders before he ${how} against ${n.city(inj.teamId === g.homeId ? g.awayId : g.homeId)}.` : `He ${how} and is expected to miss ${weeksOut(inj.days)}.`)
      }
    }
  }

  // A quiet week still has its biggest games.
  if (regular) {
    const others = rankedGames(s).filter((x) => x.g.homeId !== me && x.g.awayId !== me && x.r.winner !== null)
    for (const [i, { g, r }] of others.slice(0, limit * 2).entries()) {
      const [win, lose] = r.winner === 0 ? [g.homeId, g.awayId] : [g.awayId, g.homeId]
      const star = bestLine(r, r.winner!)
      const name = star && playerName(s, star.id)
      const verb = pickBy<[string, string]>([['Beats', 'Beat'], ['Tops', 'Top'], ['Downs', 'Down']], g.id)
      out.push({
        kind: `game${i}`, key: `game:${g.id}`, size: 20 - i, gameId: g.id,
        headline: `${n.city(win)} ${n.verb(win, ...verb)} ${n.city(lose)}, ${Math.max(...r.score)}-${Math.min(...r.score)}`,
        text: star && name ? `${name} ${performance(star.line, star.kind)}. ${n.city(win)} ${n.verb(win, 'is', 'are')} ${recText(record(season, win))}.` : `${n.city(win)} ${n.verb(win, 'is', 'are')} ${recText(record(season, win))}.`,
      })
    }
  }

  const headlines: ReviewHeadline[] = []
  const keys: string[] = []
  const usedGames = new Set<string>()
  const usedKinds = new Set<string>()
  for (const c of out.filter((x) => !(x.key in told)).sort((a, b) => b.size - a.size)) {
    if (headlines.length >= limit) break
    if (usedGames.has(c.gameId!) || usedKinds.has(c.kind)) continue
    usedGames.add(c.gameId!)
    usedKinds.add(c.kind)
    keys.push(c.key)
    headlines.push({ headline: c.headline, text: c.text, gameId: c.gameId })
  }
  return { headlines, keys }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** His place among the season's rushers, receivers or passers (0 = leader), or null when he isn't near the top. */
function leaderRank(season: SeasonState, id: string, teams: number): number | null {
  const top = Math.max(3, Math.round(teams / 4))
  let best: number | null = null
  for (const kind of YARDS) {
    const mine = season.players[id]?.regular[kind] ?? 0
    if (mine < PERFORMANCE[kind].min) continue
    const rank = Object.values(season.players).filter((p) => (p.regular[kind] ?? 0) > mine).length
    if (rank < top && (best === null || rank < best)) best = rank
  }
  return best
}

/** How the owner's regular season came out, once it is over. */
export function seasonHeadline(s: GameState): ReviewHeadline | null {
  const season = s.season
  const me = s.userFranchiseId
  if (!season?.standings[me]?.games) return null
  const n = namer(s)
  const rank = rankTeams(rankContext(s, season), s.franchises.map((f) => f.id)).indexOf(me) + 1
  const post = season.postseason
  const inBracket = post?.brackets.some((b) => b.seeds.includes(me))
  const next = !post ? '' : post.finalists ? (post.finalists.includes(me) ? ' and will play for the championship' : '') : inBracket ? ' and are in the playoffs' : ' and missed the playoffs'
  return { headline: `${n.mascot(me)} Finish ${recText(record(season, me))}`, text: `They placed ${ordinal(rank)} of ${s.franchises.length}${next}.` }
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
