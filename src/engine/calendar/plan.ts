import { OFFSEASON_STARTS, PREFERRED_WEEK_DAYS, SEASON_BOUNDS, UNBUILT_PHASES } from '@/data/calendar'
import { PHASES, type GameDate, type Phase } from '@/types/game'
import type { GameWeek, PhaseSpan, SeasonShape, YearPlan } from '@/types/calendar'
import { addDays, daysBetween, isoDate } from './dates'

// Places the year's Game Weeks (Overall Design, Draft 11 "Annual workflow"):
//  1. Seven-day spacing with the regular season opening on its preferred date.
//  2. If the season (and postseason) can't finish in time, open earlier, down to the earliest
//     allowed opener.
//  3. Still too long: compress the spacing (one value for the whole season and postseason).
// The postseason follows the regular season with no extra gap. The preseason sits right before
// the opener at seven days, compressed separately if it can't fit after its earliest date.
// Rules validation keeps season lengths possible; an impossible shape throws.

export class CalendarError extends Error {}

export function buildYearPlan(leagueYear: number, shape: SeasonShape): YearPlan {
  if (shape.regularSeasonWeeks < 1) throw new CalendarError('A season needs at least one regular-season week.')

  const next = leagueYear + 1
  const earliestOpener = isoDate(leagueYear, SEASON_BOUNDS.earliestRegularSeason)
  const preferredOpener = isoDate(leagueYear, SEASON_BOUNDS.preferredRegularSeason)
  const regularEndLimit = isoDate(next, SEASON_BOUNDS.latestRegularSeasonEnd)
  const championshipLimit = isoDate(next, SEASON_BOUNDS.latestChampionship)

  const postWeeks = shape.championshipGame ? shape.playoffWeeks + 1 : 0
  const regularGaps = shape.regularSeasonWeeks - 1

  /** The latest opener that still finishes the regular season and the championship in time. */
  const latestOpener = (days: number): GameDate => {
    let latest = addDays(regularEndLimit, -regularGaps * days)
    if (postWeeks > 0) {
      const byChampionship = addDays(championshipLimit, -(regularGaps + postWeeks) * days)
      if (byChampionship < latest) latest = byChampionship
    }
    return latest
  }

  let spacing = PREFERRED_WEEK_DAYS
  let opener: GameDate
  if (latestOpener(spacing) >= preferredOpener) opener = preferredOpener
  else if (latestOpener(spacing) >= earliestOpener) opener = latestOpener(spacing)
  else {
    opener = earliestOpener
    while (spacing > 1 && latestOpener(spacing) < earliestOpener) spacing--
    if (latestOpener(spacing) < earliestOpener) throw new CalendarError('The season is too long to fit the calendar.')
  }

  // Preseason: immediately before the opener.
  const earliestPreseason = isoDate(leagueYear, SEASON_BOUNDS.earliestPreseason)
  let preseasonSpacing = PREFERRED_WEEK_DAYS
  if (shape.preseasonWeeks > 0) {
    preseasonSpacing = Math.min(PREFERRED_WEEK_DAYS, Math.floor(daysBetween(earliestPreseason, opener) / shape.preseasonWeeks))
    if (preseasonSpacing < 1) throw new CalendarError('The preseason is too long to fit before the opener.')
  }

  const weeks: GameWeek[] = []
  for (let i = 0; i < shape.preseasonWeeks; i++) {
    weeks.push({ phase: 'Preseason', week: i + 1, date: addDays(opener, -(shape.preseasonWeeks - i) * preseasonSpacing) })
  }
  for (let i = 0; i < shape.regularSeasonWeeks; i++) {
    weeks.push({ phase: 'RegularSeason', week: i + 1, date: addDays(opener, i * spacing) })
  }
  for (let i = 0; i < postWeeks; i++) {
    const isFinal = i === postWeeks - 1
    weeks.push({
      phase: isFinal ? 'Championship' : 'Playoffs',
      week: isFinal ? 1 : i + 1,
      date: addDays(opener, (regularGaps + 1 + i) * spacing),
    })
  }

  const firstOf = (phase: GameWeek['phase']) => weeks.find((w) => w.phase === phase)?.date
  const afterRegular = addDays(opener, (regularGaps + 1) * spacing)
  const span = (start: GameDate, skipped = false): PhaseSpan => ({ start, skipped })

  const phases: Record<Phase, PhaseSpan> = {
    StartOfLeagueYear: span(isoDate(leagueYear, OFFSEASON_STARTS.StartOfLeagueYear)),
    FreeAgency: span(isoDate(leagueYear, OFFSEASON_STARTS.FreeAgency)),
    Draft: span(isoDate(leagueYear, OFFSEASON_STARTS.Draft), !shape.draftEnabled),
    OffseasonWorkouts: span(isoDate(leagueYear, OFFSEASON_STARTS.OffseasonWorkouts)),
    TrainingCamp: span(isoDate(leagueYear, OFFSEASON_STARTS.TrainingCamp)),
    Preseason: span(firstOf('Preseason') ?? opener, shape.preseasonWeeks === 0),
    RegularSeason: span(opener),
    Playoffs: span(firstOf('Playoffs') ?? afterRegular, shape.playoffWeeks === 0 || !shape.championshipGame),
    Championship: span(firstOf('Championship') ?? afterRegular, !shape.championshipGame),
    EndOfLeagueYear: span(isoDate(next, SEASON_BOUNDS.endOfLeagueYear)),
  }

  return {
    leagueYear,
    shape,
    phases,
    end: isoDate(next, OFFSEASON_STARTS.StartOfLeagueYear),
    weeks,
    spacing: { preseason: preseasonSpacing, season: spacing },
  }
}

/** The phase after this one, skipping skipped phases. Null after End of League Year. */
export function nextPhase(plan: YearPlan, phase: Phase): Phase | null {
  for (let i = PHASES.indexOf(phase) + 1; i < PHASES.length; i++) {
    const p = PHASES[i]!
    if (!plan.phases[p].skipped) return p
  }
  return null
}

/** Where Advance takes the owner: the next phase with something to see. */
export function nextStop(plan: YearPlan, phase: Phase): Phase | null {
  let next = nextPhase(plan, phase)
  while (next && UNBUILT_PHASES.includes(next)) next = nextPhase(plan, next)
  return next
}

/** The day a phase ends (exclusive): the next phase's start, or the next League Year's. */
export function phaseEnd(plan: YearPlan, phase: Phase): GameDate {
  const after = nextPhase(plan, phase)
  return after ? plan.phases[after].start : plan.end
}

export function weeksIn(plan: YearPlan, phase: Phase): GameWeek[] {
  return plan.weeks.filter((w) => w.phase === phase)
}
