import { CONTACT_PRACTICE } from '@/data/season'
import { CATASTROPHIC_SAFETY, COACHING_INFLUENCE, KICK_SETBACK, REPLAY_ERROR_REVIEW_SHARE } from '@/data/sim'
import { PROPOSAL_TEXT, type ImpactLine } from '@/data/rules/proposalText'
import type { GameState, RuleProposal } from '@/types/game'
import { ruleConditions } from '../labor/conditions'
import { simRules } from '../sim/rules'
import { basePassShare, kickGeometry, kickSuccess } from '../sim/strategy'
import { effectiveBaselines, ruleAdjustments } from './effects'
import { competitionRules } from './competition'
import { optionRule } from './rules'
import { getProposalTemplate, resolveChanges } from './proposals'
import { proposedRules } from './validate'

// What a proposal would change, as the owner sees it (Jeff, Dec 16): a direction and a rough size,
// never a number or a verdict. Each measure is worked out from the same rules and baselines the
// games are played with, before and after the proposal, so nothing here is a separate promise.
// Changes that only show up by playing games (a kickoff spot, points for a touchdown) are written
// in data/rules/proposalText.ts, from paired simulations with and without the rule.

interface Measure {
  label: string
  value: (s: GameState) => number
  /** Words for up and down; "More / Fewer" when left out. */
  up?: string
  down?: string
  /** Compared by points added, not by percentage: the sizes of a slight, small and moderate change. */
  points?: [number, number, number]
  /** Only while this holds (passing measures need a forward pass). */
  when?: (s: GameState) => boolean
}

const passing = (s: GameState) => simRules(s).forwardPass
const CALM = { temperature: 60, precipitation: 'none' as const, windMph: 0, humidity: 0.5, indoors: true }
const AVERAGE = { power: 50, accuracy: 50 }
const MEASURES: Measure[] = [
  {
    label: 'Deaths and crippling injuries',
    value: (s) => {
      const r = simRules(s)
      const C = CATASTROPHIC_SAFETY
      return ruleAdjustments(s).massInjury * 2 ** (-(r.contactSafety - 1) / C.contactSafetyHalving) * C.perEquipmentLevel ** (r.protectiveEquipment - 1)
    },
  },
  { label: 'Serious injuries', value: (s) => { const b = effectiveBaselines(s); return b.GAME_INJURY_RATE * ruleAdjustments(s).massInjury * (b.INJURY_SEVERITY[2] + b.INJURY_SEVERITY[3]) } },
  { label: 'Injuries to kick returners', value: (s) => ruleAdjustments(s).returnerInjury },
  { label: 'Injuries on kickoffs', value: (s) => ruleAdjustments(s).kickoffInjury },
  { label: 'Yards per kickoff return', value: (s) => effectiveBaselines(s).KICKOFF_RETURN_EFFICIENCY },
  { label: 'Injuries to quarterbacks', value: (s) => ruleAdjustments(s).qbInjury, when: passing },
  { label: 'Practice injuries', value: (s) => CONTACT_PRACTICE[optionRule(s, 'CONTACT_PRACTICE_RESTRICTIONS', 'Unrestricted')] ?? 1 },
  { label: 'Passing plays', value: (s) => basePassShare(simRules(s), 1, simRules(s).firstDownDistance), when: passing },
  { label: 'Completed passes', value: (s) => effectiveBaselines(s).PASS_COMPLETION_RATE, when: passing },
  { label: 'Pass length', value: (s) => effectiveBaselines(s).PASS_DEPTH_TENDENCY, up: 'Longer', down: 'Shorter', when: passing },
  { label: 'Interceptions', value: (s) => effectiveBaselines(s).PASS_INTERCEPTION_RATE, when: passing },
  { label: 'Sacks', value: (s) => effectiveBaselines(s).PASS_SACK_RATE, when: passing },
  { label: 'Yards after the catch', value: (s) => effectiveBaselines(s).PASS_YAC, when: passing },
  { label: 'Yards per run', value: (s) => effectiveBaselines(s).RUSH_AVG_GAIN },
  { label: 'Power runs for a yard or two', value: (s) => effectiveBaselines(s).RUSH_SHORT_YARDAGE_EFFICIENCY, up: 'Work better', down: 'Work less often' },
  { label: 'Fumbles', value: (s) => effectiveBaselines(s).FUMBLE_RATE },
  { label: 'Fair catches', value: (s) => ruleAdjustments(s).fairCatch },
  { label: 'Yards per punt return', value: (s) => effectiveBaselines(s).PUNT_RETURN_EFFICIENCY },
  {
    label: 'Field goals made',
    // A try from the 25-yard line, middle of the field.
    value: (s) => {
      const r = simRules(s)
      const g = kickGeometry(25 + KICK_SETBACK + (r.goalpostAtEndLine ? r.endZoneDepth : 0), 0, r.goalpostWidthFeet)
      return kickSuccess(effectiveBaselines(s), g.path, g.width, AVERAGE, AVERAGE, CALM)
    },
  },
  {
    label: 'Penalties called',
    value: (s) => { const b = effectiveBaselines(s); return (b.OFFENSIVE_INFRACTION_RATE + b.DEFENSIVE_INFRACTION_RATE + 0.15 * b.SPECIAL_TEAMS_INFRACTION_RATE) * b.OFFICIATING_DETECTION_RATE },
  },
  {
    label: 'Bad calls',
    value: (s) => { const b = effectiveBaselines(s); return b.OFFICIATING_ERROR_RATE * (simRules(s).replay === 'none' ? 1 : 1 - REPLAY_ERROR_REVIEW_SHARE * b.REPLAY_CORRECTION_RATE) },
  },
  { label: 'Cost of officials', value: (s) => competitionRules(s).officialsPerGame, up: 'Higher', down: 'Lower' },
  { label: 'How much good coaching matters', value: (s) => 100 * COACHING_INFLUENCE(simRules(s).inGameCoaching), up: 'More', down: 'Less', points: [3, 10, 25] },
  { label: 'Crowds at home games', value: (s) => ruleAdjustments(s).attendance, up: 'Bigger', down: 'Smaller' },
  { label: 'Local television money', value: (s) => ruleAdjustments(s).localTvValue * ruleAdjustments(s).tvValue, up: 'More', down: 'Less' },
  { label: 'New fans from local television', value: (s) => ruleAdjustments(s).localTvExposure },
  { label: 'Length of a game', value: (s) => 9000 + ruleAdjustments(s).commercialSeconds, up: 'Longer', down: 'Shorter' },
  { label: "Players' trust in the league", value: ruleConditions, up: 'Higher', down: 'Lower', points: [1, 3, 8] },
]

/** Under this relative change nobody would notice: left out. */
const UNNOTICED = 0.004
const size = (change: number, [slight, small, moderate]: readonly [number, number, number]) =>
  change < slight ? 'slightly' : change < small ? 'a little' : change < moderate ? 'noticeably' : 'a lot'

/** The league as it would be with the proposal in the rulebook and everything else unchanged. */
export function withRuleChange(s: GameState, p: Pick<RuleProposal, 'id' | 'changes'>): GameState {
  const enacted = proposedRules(s.rules.enacted, p.changes)
  const history = [...s.rules.history, ...p.changes.map((c) => ({ leagueYear: s.clock.leagueYear, ruleId: c.ruleId, from: s.rules.enacted[c.ruleId] ?? null, to: c.value, proposalIds: [p.id] }))]
  return { ...s, rules: { ...s.rules, enacted, history } }
}

/** What the proposal would change, biggest first. */
export function proposalImpact(s: GameState, p: Pick<RuleProposal, 'id' | 'templateId' | 'changes'>): ImpactLine[] {
  // Judged on top of what is already accepted for next March 1.
  const base = s.rules.pending.reduce((g, c) => ({ ...g, rules: { ...g.rules, enacted: { ...g.rules.enacted, [c.ruleId]: c.value }, history: c.proposalIds ? [...g.rules.history, { leagueYear: g.clock.leagueYear, ruleId: c.ruleId, from: s.rules.enacted[c.ruleId] ?? null, to: c.value, proposalIds: c.proposalIds }] : g.rules.history } }), s)
  const t = getProposalTemplate(p.templateId)
  const after = withRuleChange(base, { id: p.id, changes: (t && resolveChanges(t, base.rules.enacted)) ?? p.changes })
  const worked = MEASURES.filter((m) => (m.when ?? (() => true))(after)).flatMap((m) => {
    const [x, y] = [m.value(base), m.value(after)]
    const change = m.points ? y - x : x ? y / x - 1 : 0
    const weight = m.points ? Math.abs(change) / m.points[2] : Math.abs(change) / 0.25
    if (Math.abs(change) < (m.points ? 0.05 : UNNOTICED)) return []
    const line: ImpactLine = [m.label, change > 0 ? (m.up ?? 'More') : (m.down ?? 'Fewer'), size(Math.abs(change), m.points ?? [0.03, 0.1, 0.25])]
    return [{ line, weight }]
  })
  return [...worked.sort((a, b) => b.weight - a.weight).map((w) => w.line), ...(PROPOSAL_TEXT[p.templateId]?.also ?? [])]
}
