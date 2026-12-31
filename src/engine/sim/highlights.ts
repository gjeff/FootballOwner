import { HIGHLIGHTS, MANDATORY_INJURY_DAYS } from '@/data/sim'
import { injuryPhrase, weeksOut } from '../players/injuries'
import type { GameInput, HighlightTag, InjuryOutcome, PlayRecord } from './types'

// Highlights (§15): roughly 8-15 notable plays, injuries expected to miss the next game always
// included. A highlight is a tag on the play itself (no separate entity), colored relative to
// the owner's franchise.

// Injury titles are coloured by how bad the injury is, for either team (Jeff, Dec 12).
const INJURY_STATUS: Record<InjuryOutcome['severity'], HighlightTag['titleStatus']> = { minor: 'Neutral', moderate: 'Yellow', serious: 'Red', major: 'Red' }

export function selectHighlights(plays: PlayRecord[], injuries: InjuryOutcome[], input: GameInput, fieldLength: number): [number, HighlightTag][] {
  const owner = input.ownerTeamId === input.home.id ? 0 : input.ownerTeamId === input.away.id ? 1 : null
  const status = (good: 0 | 1 | null): HighlightTag['titleStatus'] => (owner === null || good === null ? 'Neutral' : good === owner ? 'Green' : 'Red')
  const mandatory = new Map<number, HighlightTag>()
  for (const inj of injuries) {
    if (inj.days < MANDATORY_INJURY_DAYS && !inj.catastrophic) continue
    const side = inj.teamId === input.home.id ? input.home : input.away
    const hurt = side.players.find((p) => p.id === inj.playerId)
    const name = `${hurt?.name ?? 'A player'} (${side.abbreviation})`
    const tag: HighlightTag = inj.catastrophic
      ? { text: `${name} is carried from the field after a catastrophic injury`, title: 'Tragedy', titleStatus: 'Red', icon: 'catastrophe' }
      : { text: `${name} ${injuryPhrase(inj.playerId, input.date, inj.days, hurt?.position)} (out ${weeksOut(inj.days)})`, title: 'Injury', titleStatus: INJURY_STATUS[inj.severity], icon: 'injury' }
    if (!mandatory.has(inj.playIndex)) mandatory.set(inj.playIndex, tag)
  }
  const scored: { i: number; score: number; tag: HighlightTag }[] = []
  let prevWp = 0.5
  let prevLead = 0
  for (const p of plays) {
    const swing = Math.abs(p.wp - prevWp)
    prevWp = p.wp
    const lead = Math.sign(p.scoreAfter[0] - p.scoreAfter[1])
    const leadChange = lead !== 0 && prevLead !== 0 && lead !== prevLead
    if (lead !== 0) prevLead = lead
    let score = 0
    let tag: HighlightTag | null = null
    if (p.score) {
      const k = p.score.kind
      score = k === 'touchdown' ? 4 : k === 'fieldGoal' ? 3 : k === 'safety' ? 3 : 1
      tag = { text: p.text, title: k === 'touchdown' ? 'Touchdown!' : k === 'fieldGoal' ? 'Field Goal' : k === 'safety' ? 'Safety' : undefined, titleStatus: status(p.score.team), icon: k === 'touchdown' ? 'touchdown' : k === 'fieldGoal' ? 'fieldGoal' : k === 'safety' ? 'safety' : 'touchdown' }
    } else if (p.turnover === 'fumble' || p.turnover === 'interception' || p.turnover === 'puntRecovery') {
      score = 3
      tag = { text: p.text, title: p.turnover === 'interception' ? 'Interception' : 'Turnover', titleStatus: status((1 - p.offense) as 0 | 1), icon: 'turnover' }
    } else if (p.turnover === 'downs' && p.toGo <= 2) {
      score = 2
      tag = { text: p.text, title: 'Stopped', titleStatus: status((1 - p.offense) as 0 | 1), icon: 'stop' }
    } else if (Math.abs(p.yards) >= fieldLength * HIGHLIGHTS.longGainFraction && (p.type === 'rush' || p.type === 'pass' || p.type === 'punt' || p.type === 'kickoff')) {
      score = 2
      tag = { text: p.text, title: 'Big Play', titleStatus: status(p.type === 'punt' ? null : p.offense), icon: 'bigPlay' }
    } else if (/blocked/.test(p.text)) {
      score = 2.5
      tag = { text: p.text, title: 'Blocked!', titleStatus: status((1 - p.offense) as 0 | 1), icon: 'turnover' }
    }
    if (tag) {
      score += swing * 10 + (leadChange ? 2 : 0)
      scored.push({ i: p.index, score, tag })
    } else if (swing >= HIGHLIGHTS.wpSwing) {
      scored.push({ i: p.index, score: 1 + swing * 10, tag: { text: p.text, titleStatus: 'Neutral', icon: 'bigPlay' } })
    }
  }
  const chosen = new Map<number, HighlightTag>(mandatory)
  const room = Math.max(0, HIGHLIGHTS.max - chosen.size)
  for (const s of scored.sort((a, b) => b.score - a.score).slice(0, room)) if (!chosen.has(s.i)) chosen.set(s.i, s.tag)
  return [...chosen.entries()].sort((a, b) => a[0] - b[0])
}
