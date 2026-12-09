import type { GameState } from '@/types/game'
import type { CoachRole } from '@/types/people'
import { hasInnovation } from '../../events/innovations'

/** Named coaching jobs every franchise fills (Talent Pool §20.1): coordinators arrive with their innovation. */
export const coachRolesFor = (s: Pick<GameState, 'clock' | 'events'>): CoachRole[] =>
  hasInnovation(s, 'COACHING_COORDINATORS') ? ['HC', 'OC', 'DC'] : ['HC']
