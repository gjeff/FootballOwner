import { hasWorldData } from './world'

export interface Era {
  year: number
  title: string
  blurb: string
  /** Default name; the player can change it. */
  leagueName: string
  teams: { default: number; min: number; max: number }
  /** Ordered by priority. The first (teams - 1) cities the player hasn't taken become AI teams. */
  cityIds: string[]
}

// Era-defined ceiling, but never more teams than there are cities to fill them.
export const maxTeams = (era: Era) => Math.min(era.teams.max, era.cityIds.length)

// Eras that aren't built yet: an empty city pool keeps them disabled on the Year screen.
const unbuilt: Pick<Era, 'leagueName' | 'teams' | 'cityIds'> = {
  leagueName: 'The League',
  teams: { default: 0, min: 0, max: 0 },
  cityIds: [],
}

export const ERAS: Era[] = [
  {
    year: 1890,
    title: 'First Army-Navy Game',
    blurb: 'Football is a college sport. You are building the first professional clubs.',
    leagueName: 'The League',
    teams: { default: 6, min: 4, max: 8 },
    // Canton is the Canton-Massillon metro, so Massillon is not a separate pick.
    cityIds: ['canton-oh', 'akron-oh', 'cleveland-oh', 'youngstown-oh', 'toledo-oh', 'columbus-oh', 'dayton-oh', 'cincinnati-oh'],
  },
  { year: 1906, title: 'Formation of the NCAA', blurb: '', ...unbuilt },
  { year: 1920, title: 'Start of the NFL', blurb: '', ...unbuilt },
  { year: 1936, title: 'First NFL Draft', blurb: '', ...unbuilt },
  { year: 1966, title: 'Super Bowl Era', blurb: '', ...unbuilt },
  {
    year: 1983,
    title: 'Start of the Modern Era',
    blurb: 'The 1983 QB Draft along with the rise of the West Coast Offense starts the NFL as we know it',
    ...unbuilt,
  },
  { year: new Date().getFullYear(), title: 'Into the Future', blurb: '', ...unbuilt },
]

// An era needs a city pool and its per-start-year world file; otherwise it shows disabled.
export const isEraPlayable = (era: Era) => era.cityIds.length > 0 && hasWorldData(era.year)

export function getEra(year: number): Era {
  const era = ERAS.find((e) => e.year === year)
  if (!era) throw new Error(`Unknown era: ${year}`)
  return era
}
