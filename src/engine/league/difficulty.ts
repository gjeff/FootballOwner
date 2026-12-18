import type { Era } from '@/data/eras'
import type { Difficulty, GameOptions, PersonnelInvolvement } from '@/types/game'

type Preset = Exclude<Difficulty, 'custom'>

// Placeholder values: tune as the sim comes online.
const PRESETS: Record<Preset, Omit<GameOptions, 'difficulty' | 'personnelInvolvement' | 'finances'> & { capitalMultiplier: number }> = {
  easy: { complexity: 'simple', injuryFrequency: 0.7, scoutingAccuracy: 1.2, allowTeamsToFold: false, allowLaborStoppages: false, events: 'none', capitalMultiplier: 1.5 },
  normal: { complexity: 'standard', injuryFrequency: 1.0, scoutingAccuracy: 1.0, allowTeamsToFold: true, allowLaborStoppages: true, events: 'real', capitalMultiplier: 1.0 },
  hard: { complexity: 'full', injuryFrequency: 1.3, scoutingAccuracy: 0.8, allowTeamsToFold: true, allowLaborStoppages: true, events: 'made-up', capitalMultiplier: 0.7 },
}

/**
 * Max significant acquisition decisions per window (Draft 13 §5, proposed presets). The Draft uses
 * only whether it is Delegated: otherwise the owner makes every pick he wants (Jeff, Dec 17).
 */
export const INVOLVEMENT_LIMITS: Record<PersonnelInvolvement, number> = {
  delegated: 0,
  light: 1,
  standard: 3,
  detailed: 5,
  extensive: 8,
}

export const DEFAULT_INVOLVEMENT: GameOptions['personnelInvolvement'] = { freeAgency: 'standard', draft: 'standard' }

/**
 * Options for a difficulty preset. Personnel Involvement is how many decisions the owner wants,
 * not how hard the game is, so presets keep whatever the player chose for it.
 */
export function buildOptions(
  difficulty: Preset,
  era: Era,
  personnelInvolvement: GameOptions['personnelInvolvement'] = DEFAULT_INVOLVEMENT,
): GameOptions {
  const { capitalMultiplier, ...p } = PRESETS[difficulty]
  // Nothing real is dated after a present-day start, so Real Events would be None: default to Made-Up.
  const events = p.events === 'real' && era.realEventsAvailable === false ? 'made-up' : p.events
  return {
    difficulty,
    ...p,
    events,
    finances: { initialCapital: Math.round(era.initialCapital * capitalMultiplier) },
    personnelInvolvement: { ...personnelInvolvement },
  }
}
