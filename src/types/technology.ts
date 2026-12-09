/** Media channels. Shared by technology (who can be reached) and finance (media deals). */
export type MediaCategory = 'newspaper' | 'radio' | 'television' | 'cable' | 'internet' | 'streaming'
export type AudienceReach = 'local' | 'regional' | 'national'
export type PopularityBenefit = 'low' | 'moderate' | 'high'

// Technology & Infrastructure (see "Detail - Technology & Infrastructure"). Most technology is
// innovation events (engine/events/innovations.ts); this is the little that is stored.
// Fractions throughout (0.25 = 25%). The Travel Cost Index is 100 in the reference year 2000.

/** Media with a stored public accessibility percentage (T&I §5.3, §12.1). */
export const ELECTRONIC_MEDIA = ['radio', 'television', 'cable', 'internet'] as const
export type ElectronicMedium = (typeof ELECTRONIC_MEDIA)[number]

export type MediaAccess = Record<ElectronicMedium, number>

export interface TechnologyRecord {
  year: number
  travelCostIndex: number
  access: MediaAccess
}

export interface TechnologyState {
  /** League year the current values belong to. */
  year: number
  /** Real cost of moving a team a standard distance, 2000 = 100 (T&I §4.3). */
  travelCostIndex: number
  /**
   * Continuous efficiency gains after the historical timeline (T&I §11.3): 1 until they start,
   * then drifting toward a floor. Multiplies the index from innovations.
   */
  efficiency: number
  /** Share of the population able to use each electronic medium. */
  access: MediaAccess
  /** One record per year, including the starting year (T&I §13.1). */
  history: TechnologyRecord[]
}
