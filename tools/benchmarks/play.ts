// Plays one league on its own for the Progress screen's "average" (Jeff, Dec 30), one line per
// League Year. Every franchise is run by the game's AI owners; the league's decisions are taken at
// a rate drawn for the run, so leagues differ as real owners' would. See README.md to run them all.
import { appendFileSync, writeFileSync } from 'node:fs'
import { getEra } from '@/data/eras'
import { respondToLeagueMedia } from '@/engine/finance/league/edit'
import { buildOptions } from '@/engine/league/difficulty'
import { createNewGame } from '@/engine/league/newGame'
import { acceptProposal, rejectProposal } from '@/engine/rules/proposals'
import { nextPhase } from '@/engine/testSupport'

const [year, type, seed, years, dir] = [Number(process.argv[2]), process.argv[3] as 'new' | 'existing', Number(process.argv[4]), Number(process.argv[5]), process.argv[6]]
const era = getEra(year)
let h = seed * 7919
const rnd = () => { h = (h * 16807 + 11) % 2147483647; return h / 2147483647 }
rnd()
rnd()
/** How often this league says yes to a rule proposal, and takes the exclusive media deal. */
const accept = 0.15 + rnd() * 0.5
const exclusive = rnd()
let s = createNewGame({ startYear: year, cityId: era.takeover?.slots[0] ?? era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, leagueType: type, options: buildOptions('normal', era) }, seed, { noOwner: true })
const out = `${dir}/${year}-${type}-${seed}.jsonl`
writeFileSync(out, JSON.stringify({ year, type, seed, accept, exclusive, teams: s.franchises.length }) + '\n')
const seen = new Set<string>()
while (s.clock.leagueYear < year + years && !s.gameOver) {
  const y = s.clock.leagueYear
  while (s.clock.leagueYear === y && !s.gameOver) {
    for (const p of s.rules.proposals) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      s = rnd() < accept ? acceptProposal(s, p.id) : rejectProposal(s, p.id)
    }
    for (const o of s.leagueFinances?.media.opportunities ?? []) {
      const kind = rnd() < exclusive
      s = respondToLeagueMedia(s, o.id, (o.proposals.find((p) => p.exclusive === kind) ?? o.proposals[0]!).id)
    }
    s = nextPhase(s)
  }
  const lf = s.leagueFinances!.history.find((r) => r.year === y)
  appendFileSync(out, JSON.stringify({
    y, price: lf?.priceLevel, combined: lf?.combinedValue, crev: lf?.consolidatedRevenue, cexp: lf?.consolidatedExpenses,
    world: s.world.history.filter((r) => r.year === y || r.year === y + 1),
    teams: s.franchises.map((f) => { const r = s.finances[f.id]?.history.find((x) => x.year === y); return r && { id: f.id, v: r.franchiseValue, p: r.profit, r: Object.values(r.revenue).reduce((a, b) => a + b, 0) } }).filter(Boolean),
  }) + '\n')
}
