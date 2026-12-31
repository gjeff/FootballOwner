import { EVENT_CATALOG } from '@/data/events'
import { AGE_THRESHOLDS, STAFF } from '@/data/talent'
import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import { adoption } from '../events/innovations'
import { interpolate } from '../util/interpolate'

// Era- and innovation-dependent ages (Talent Pool §15.7, §15.8, §25.2). Derived every time,
// never stored: an innovation's effect grows as it is adopted and applies prospectively.

type View = Pick<GameState, 'clock' | 'events'>

const TALENT_INNOVATIONS = EVENT_CATALOG.definitions.filter((d) => d.innovationData?.talent)

export interface TalentEffects {
  peakAge: number
  declineAge: number
  development: number
  injury: number
}

/** Sum of every innovation's talent effects, each scaled by how far it has been adopted. */
export function talentEffects(s: View): TalentEffects {
  const out: TalentEffects = { peakAge: 0, declineAge: 0, development: 0, injury: 0 }
  for (const d of TALENT_INNOVATIONS) {
    const a = adoption(s, d.id)
    if (!a) continue
    const t = d.innovationData!.talent!
    out.peakAge += (t.peakAge ?? 0) * a
    out.declineAge += (t.declineAge ?? 0) * a
    out.development += (t.development ?? 0) * a
    out.injury += (t.injury ?? 0) * a
  }
  return out
}

/** Peak Development Age and Decline Age for a position this year, never closer than one year, and how fast he fades after. */
export function ageThresholds(s: View, position: Position, effects: TalentEffects = talentEffects(s)) {
  const base = AGE_THRESHOLDS[position]
  const peak = base.peak + effects.peakAge
  const decline = Math.max(peak + 1, base.decline + effects.declineAge * base.medicine)
  return { peak, decline, fade: base.fade }
}

/** When coaches and General Managers begin to fade (§25.2). */
export const staffDeclineAge = (year: number) => interpolate(STAFF.declineAge, year)
