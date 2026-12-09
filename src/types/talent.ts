// Talent Pool & Development (see "Detail - Talent Pool"). Only the Overall Athletic Baseline
// and Football Participation evolve on their own (§28.1); everything else is recalculated
// each Start of League Year from them and the rest of the simulation, and kept as history.

/** This year's calculated measurements (§28.2). Cached, never evolved. */
export interface TalentMeasures {
  /** Typical obtainable football pay this year, nominal (§6.3). */
  footballPay: number
  /** Expected professional career, in seasons (§6.4). */
  careerLength: number
  /** Share of a football career's value lost to injury (§6.6). */
  injuryPenalty: number
  /** Football lifetime earnings over ordinary lifetime earnings (§6.5). 1 = no better. */
  lifetimeRatio: number
  /** 0-100. 50 = no better than ordinary work; diminishing returns above (§6.9). */
  careerAttractiveness: number
  /** The same at league-average pay: what participation judges the league's pay against. */
  normalAttractiveness: number
  /** 0-1: from supplemental occupation to full profession (§6.10). */
  professionalization: number
  /** Index on the Overall Athletic Baseline's scale, plus football-specific improvements (§7). */
  developmentEnvironment: number
  /** Athletes in one year's cohort capable of becoming professionals (§8). */
  qualitySupply: number
  /** Players the league needs from each new cohort: roster spots / career length (§8.4). */
  annualDemand: number
  /** Average ability of a typical rookie class at this supply and demand (§9). */
  rookieQuality: number
}

export interface TalentRecord extends TalentMeasures {
  year: number
  athleticBaseline: number
  participation: number
  nationalEarnings: number
  /** Filled in as the year's people processing happens; 0 until then. */
  rookies: number
  averageRookie: number
  averageActive: number
  emergencyPlayers: number
  playerRetirements: number
  averageRetirementAge: number
  coaches: number
  gms: number
}

export interface TalentState {
  /** League year the values belong to. */
  year: number
  /** 2000 = 100, unbounded (§3.2). */
  athleticBaseline: number
  /** 0-100 index, not a literal percentage (§4.2). */
  participation: number
  measures: TalentMeasures
  history: TalentRecord[]
}
