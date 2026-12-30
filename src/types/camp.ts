// Training Camp (Jeff, Dec 30): what a franchise works on in July, and how it went.

export type CampFocus = 'starters' | 'backups' | 'young'

export interface CampPlan {
  /** Offense's share of the work that isn't Special Teams', 0-100; defense gets the rest. */
  offense: number
  /** Who gets the work: three shares of 100. */
  focus: Record<CampFocus, number>
  /** 0-100: harder camps teach more and hurt more. */
  difficulty: number
}

export interface CampNote {
  kind: 'shine' | 'struggle' | 'injury'
  text: string
  playerId: string
  teamId: string
}

export interface CampReport {
  year: number
  /** The camp the owner ran, and the average difficulty of the others. */
  plan: CampPlan
  leagueDifficulty: number
  own: CampNote[]
  league: CampNote[]
  /** Players hurt badly enough to miss time (a week or more): the owner's, and the average of the other clubs. */
  hurt: number
  leagueHurt: number
  /** Of those, how many of the owner's will miss games that count. */
  missing: number
}

export interface TrainingCampState {
  year: number
  /** The other franchises' plans, drawn when camp opens. */
  plans: Record<string, CampPlan>
  /** What the owner changed from his defaults for this camp only. */
  owner: Partial<CampPlan>
  report: CampReport | null
}
