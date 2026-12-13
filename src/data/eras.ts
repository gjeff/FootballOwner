import { hasWorldData } from './world'
import type { UniverseConfig } from '@/types/game'

export interface Era {
  year: number
  title: string
  blurb: string
  /** Default name; the player can change it. */
  leagueName: string
  teams: { default: number; min: number; max: number }
  /** Ordered by priority. The first (teams - 1) cities the player hasn't taken become AI teams. */
  cityIds: string[]
  /** A franchise's standard starting cash in this era's dollars; difficulty scales the player's. */
  initialCapital: number
  /** STAND-IN for roster rules: players per team by position, and the people pool's size. */
  universe: UniverseConfig
  /**
   * Taking over a franchise in an established league (Into the Future) instead of founding one.
   * Franchises, fans, finances and people start as an existing league's, not a start-up's.
   */
  takeover?: TakeoverSetup
  /** False when no real-world event is dated after the start: Real Events default to Made-Up. */
  realEventsAvailable?: boolean
}

export interface TakeoverSetup {
  /** The established league's franchise metros, one entry per franchise (a metro may appear twice). */
  slots: string[]
  /** Metros that can take extra franchises above the slots, or replace dropped ones later. */
  candidates: string[]
  /** Display-only founding years for the established franchises (no gameplay effect). */
  establishedYears: [number, number]
}

// Era-defined ceiling, but never more teams than there are cities (or franchise slots) to fill them.
export const maxTeams = (era: Era) =>
  Math.min(era.teams.max, era.takeover ? era.takeover.slots.length + era.takeover.candidates.length : era.cityIds.length)

// Eras that aren't built yet: an empty city pool keeps them disabled on the Year screen.
const unbuilt: Pick<Era, 'leagueName' | 'teams' | 'cityIds' | 'initialCapital' | 'universe'> = {
  leagueName: 'The League',
  teams: { default: 0, min: 0, max: 0 },
  cityIds: [],
  initialCapital: 10_000,
  universe: { roster: {}, hasGms: false, buffer: { players: 0, coaches: 0, gms: 0 } },
}

export const ERAS: Era[] = [
  {
    year: 1890,
    title: 'First Army-Navy Game',
    blurb: 'In 1890, Football is really just a college sport. You are building the first professional clubs.',
    leagueName: 'The League',
    teams: { default: 6, min: 4, max: 8 },
    // Canton is the Canton-Massillon metro, so Massillon is not a separate pick.
    cityIds: ['canton-oh', 'akron-oh', 'cleveland-oh', 'youngstown-oh', 'toledo-oh', 'columbus-oh', 'dayton-oh', 'cincinnati-oh'],
    initialCapital: 20_000, // placeholder
    universe: {
      // 16 = MAX_ROSTER_SIZE in 1890: 11 starters (one-platoon) and 5 backups.
      roster: { QB: 2, RB: 5, OL: 6, TE: 3 },
      hasGms: true,
      buffer: { players: 0.25, coaches: 0.5, gms: 0.5 },
    },
  },
  { year: 1906, title: 'Formation of the NCAA', blurb: '', ...unbuilt },
  {
    // A founding start like 1890 (Jeff, Dec 12: 1890, 1906 and 1920 found a new league), under the
    // 1920 rulebook (Rules Catalog Draft 19) and baselines (Gameplay Baselines Draft 11).
    year: 1920,
    title: 'Start of the NFL',
    blurb: 'Pro football is a scramble of town teams and barnstormers. You are one of the clubs founding a real league.',
    leagueName: 'The League',
    // 14 clubs founded the APFA in 1920; 21 played in 1921.
    teams: { default: 14, min: 8, max: 18 },
    // The 1920 APFA clubs' cities first (Chicago once), then early joiners.
    cityIds: [
      'canton-oh', 'akron-oh', 'dayton-oh', 'cleveland-oh', 'chicago-il', 'decatur-il', 'rock-island-il', 'buffalo-ny',
      'rochester-ny', 'columbus-oh', 'detroit-mi', 'hammond-in', 'muncie-in',
      'green-bay-wi', 'minneapolis-mn', 'milwaukee-wi', 'louisville-ky', 'evansville-in', 'toledo-oh', 'cincinnati-oh',
    ],
    // PROVISIONAL: 1890's $20,000 scaled by national earnings ($480 → $1,400).
    initialCapital: 60_000,
    universe: {
      // 18 = MAX_ROSTER_SIZE in 1920: 11 one-platoon starters and 7 backups (Limited Re-entry).
      roster: { QB: 2, RB: 6, OL: 7, TE: 3 },
      hasGms: true,
      buffer: { players: 0.25, coaches: 0.5, gms: 0.5 },
    },
  },
  { year: 1936, title: 'First NFL Draft', blurb: '', ...unbuilt },
  { year: 1966, title: 'Super Bowl Era', blurb: '', ...unbuilt },
  {
    year: 1983,
    title: 'Start of the Modern Era',
    blurb: 'The 1983 QB Draft along with the rise of the West Coast Offense starts the NFL as we know it',
    ...unbuilt,
  },
  {
    // Pinned to the year of the bundled data; it moves only when the data is refreshed (Jeff, Dec 12).
    year: 2026,
    title: 'Into the Future',
    blurb: 'Pro football is the biggest show in the country. You take over one of the franchises in the established league. Where the game goes from here is up to you.',
    leagueName: 'The League',
    teams: { default: 32, min: 24, max: 36 },
    // The pickable franchise metros (each once); TAKEOVER_2026.slots says how many teams each holds.
    cityIds: [],
    initialCapital: 60_000_000, // PROVISIONAL (Into the Future §7.3): ~10% of a franchise's annual expenses
    universe: {
      // 53 = MAX_ROSTER_SIZE in 2026. The buffer stands in for practice squads and street free agents.
      roster: { QB: 3, RB: 4, WR: 6, TE: 3, OL: 9, DL: 6, EDGE: 5, LB: 5, DB: 10, K: 1, P: 1 },
      hasGms: true,
      buffer: { players: 0.4, coaches: 0.5, gms: 0.5 },
    },
    takeover: {
      // The 30 franchise metros, New York and Los Angeles twice (32 slots).
      slots: [
        'new-york-ny', 'new-york-ny', 'los-angeles-ca', 'los-angeles-ca', 'chicago-il', 'dallas-tx', 'houston-tx',
        'washington-dc', 'philadelphia-pa', 'miami-fl', 'atlanta-ga', 'boston-ma', 'phoenix-az', 'san-francisco-ca',
        'detroit-mi', 'seattle-wa', 'minneapolis-mn', 'tampa-fl', 'denver-co', 'baltimore-md', 'charlotte-nc',
        'kansas-city-mo', 'las-vegas-nv', 'cincinnati-oh', 'cleveland-oh', 'pittsburgh-pa', 'indianapolis-in',
        'nashville-tn', 'jacksonville-fl', 'new-orleans-la', 'buffalo-ny', 'green-bay-wi',
      ],
      candidates: [
        'san-antonio-tx', 'austin-tx', 'portland-or', 'sacramento-ca', 'salt-lake-city-ut', 'san-diego-ca', 'st-louis-mo',
        'orlando-fl', 'columbus-oh', 'oklahoma-city-ok', 'raleigh-nc', 'louisville-ky', 'memphis-tn', 'birmingham-al',
        'hartford-ct', 'san-jose-ca', 'riverside-ca', 'milwaukee-wi',
      ],
      establishedYears: [1920, 2002],
    },
    realEventsAvailable: false,
  },
]

// The takeover era's pickable cities: every slot metro once.
for (const era of ERAS) if (era.takeover) era.cityIds = [...new Set(era.takeover.slots)]

// An era needs a city pool and its per-start-year world file; otherwise it shows disabled.
export const isEraPlayable = (era: Era) => era.cityIds.length > 0 && hasWorldData(era.year)

export function getEra(year: number): Era {
  const era = ERAS.find((e) => e.year === year)
  if (!era) throw new Error(`Unknown era: ${year}`)
  return era
}
