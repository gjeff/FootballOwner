import { ABILITY, DEVELOPMENT, ENTRY_AGE, MIN_ROOKIE_INTAKE, STAFF } from '@/data/talent'
import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import { updateTalentRecord } from '@/engine/talent/background'
import { ageThresholds, talentEffects } from '@/engine/talent/thresholds'
import { interpolate } from '../../util/interpolate'
import { createRng } from '../../util/rng'
import { abilityAtAge, drawProspect, makeCoach, makeGm, makePlayer, type Cohort } from './people'
import { footballCapability } from './ratings'
import { optionRule } from '../../rules/rules'
import { coachRolesFor } from './roles'

const withBuffer = (slots: number, buffer: number) => slots + Math.ceil(slots * buffer)

/**
 * Staff candidates beyond the buffer, per named role, so the owner's shortlists (held back while
 * he decides) never leave an AI franchise without anyone to hire (General Management & Coaching §8, §13).
 */
const SHORTLIST_MARGIN = 5

/** New people needed for one group: the shortfall against its buffered target, never less than the intake floor. */
const intake = (slots: number, buffer: number, have: number, floor: number, founding: boolean) => {
  const shortfall = Math.max(0, withBuffer(slots, buffer) - have)
  return founding ? shortfall : Math.max(shortfall, Math.ceil(slots * floor))
}

/**
 * New game: the whole initial population, across ages and career stages (Talent Pool §14,
 * §22). Every later Start of League Year: the annual rookie class and new staff candidates
 * (§12, §21.3), once per year. New people are unattached.
 */
export function replenishUniverse(state: GameState, opts: { founding?: boolean } = {}): GameState {
  const founding = !!opts.founding
  if (!founding) {
    // The founding population is that year's intake; otherwise only one class a year.
    if (state.clock.leagueYear <= state.league.foundedYear) return state
    const last = state.talent.history[state.talent.history.length - 1]
    if (last?.year === state.clock.leagueYear && last.rookies > 0) return state
  }

  const cfg = state.league.universe
  const teams = state.franchises.length
  const year = state.clock.leagueYear
  const m = state.talent.measures
  const rng = createRng(state.rngState)
  const effects = talentEffects(state)
  let nextId = state.nextEntityId
  const newId = (prefix: string) => `${prefix}-${nextId++}`

  // Rookie class size, position by position (§12.3-§12.6); no draft yet, so no draft class need.
  const needs = (Object.entries(cfg.roster) as [Position, number][]).map(([position, perTeam]) => {
    const have = state.players.filter((p) => p.position === position).length
    return [position, intake(teams * perTeam, cfg.buffer.players, have, MIN_ROOKIE_INTAKE, founding)] as const
  })
  const classSize = needs.reduce((t, [, n]) => t + n, 0)
  // The founding population covers several cohorts at once (§14.3).
  const cohort: Cohort = {
    classSize,
    supply: m.qualitySupply * (founding ? ABILITY.foundingCohorts : 1),
    developmentEnvironment: m.developmentEnvironment,
  }

  // Under unlimited substitution, football develops one-way specialists (Gameplay Baselines §9;
  // the handoff's "specialist generation as substitution rules relax"). Earlier rules keep everyone two-way.
  const specialist = optionRule(state, 'SUBSTITUTION_RULE', 'No Re-entry') === 'Unlimited'
  const players = [...state.players]
  const rookies: number[] = []
  for (const [position, n] of needs) {
    const th = ageThresholds(state, position, effects)
    for (let i = 0; i < n; i++) {
      const age = founding
        ? rng.bell(25, 3.5, 18, 36)
        : rng.bell(interpolate(ENTRY_AGE.mean, year), interpolate(ENTRY_AGE.sd, year), ...ENTRY_AGE.range)
      const prospect = drawProspect(cohort, rng)
      const made = makePlayer({ id: newId('p'), year, position, teamId: null, age, ability: abilityAtAge(prospect, age, th, rng, founding ? 0 : DEVELOPMENT.learningYears), prospect, rng, specialist })
      // A rookie class (not the founding population) is the year's draft class when there is a Draft.
      const p = founding ? made : { ...made, entryYear: year }
      players.push(p)
      rookies.push(footballCapability(p))
    }
  }

  const roles = coachRolesFor(state).length
  const coaches = [...state.coaches]
  for (let i = intake(teams * roles, cfg.buffer.coaches, coaches.length - SHORTLIST_MARGIN * roles, STAFF.minIntake, founding); i > 0; i--) {
    coaches.push(makeCoach({ id: newId('c'), year, teamId: null, founding, rng }))
  }

  const gms = [...state.gms]
  if (cfg.hasGms) {
    for (let i = intake(teams, cfg.buffer.gms, gms.length - SHORTLIST_MARGIN, STAFF.minIntake, founding); i > 0; i--) {
      gms.push(makeGm({ id: newId('g'), year, teamId: null, founding, rng }))
    }
  }

  const next = { ...state, players, coaches, gms, rngState: rng.state(), nextEntityId: nextId }
  if (founding) return next
  return updateTalentRecord(next, () => ({
    rookies: rookies.length,
    averageRookie: rookies.length ? Math.round((rookies.reduce((a, b) => a + b, 0) / rookies.length) * 10) / 10 : 0,
  }))
}
