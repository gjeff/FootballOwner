import { hasWorldData } from './world'
import type { UniverseConfig } from '@/types/game'
import type { MediaCategory } from '@/types/finance'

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
  /** Established stadiums' capacity range (Into the Future §7.4), on a log scale of nearby league fans. */
  stadiumCapacity: { min: number; max: number }
  /** Nearby league fans at the bottom and top of that range. Default `TAKEOVER_STADIUM.fans` (500,000–8,000,000). */
  stadiumFans?: { low: number; high: number }
  /** Scales the 2026 roof chances by climate (`TAKEOVER_STADIUM.roofChance`) for an era with fewer domes. Default 1. */
  roofScale?: number
  /**
   * How unevenly the established rosters are dealt. Players go out position by position in snake
   * order on true ability plus noise; this is the noise, in standard deviations of that position's
   * ability. 0 = near-perfect parity; about 3 ≈ a purely random deal. Tuned to each era's spread of
   * team point differentials. STAND-IN until existing-league initialization simulates prior seasons.
   */
  rosterSpread: number
  /**
   * League-wide media deals already running at the start (Into the Future §7.2): the last season
   * each covers, as years after the start year, and its length. Amounts are the typical offer.
   */
  media: { category: MediaCategory; exclusive: boolean; endsIn: number; duration: number }[]
}

// Era-defined ceiling, but never more teams than there are cities (or franchise slots) to fill them.
export const maxTeams = (era: Era) =>
  Math.min(era.teams.max, era.takeover ? era.takeover.slots.length + era.takeover.candidates.length : era.cityIds.length)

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
  {
    // A founding start like 1890 (Jeff, Dec 12: 1890 and 1920 found a new league), under the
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
  {
    // Replaces the 1906 and 1936 starts (Jeff, Dec 14). An existing league like 1966, 1983 and 2026, under
    // the NFL's first rulebook of its own (Rules Catalog Draft 24) and the 1933 baselines (Gameplay
    // Baselines Draft 17). Setup: claude/1933 Start - Proposed Catalog Columns.md.
    year: 1933,
    title: 'Forward Pass is Legal',
    blurb: 'Most modern passing rules were established, and the first Championship game was played',
    leagueName: 'The League',
    teams: { default: 10, min: 8, max: 14 },
    cityIds: [],
    initialCapital: 850_000, // PROVISIONAL: 2026's $60M scaled by national earnings ($72,800 → ≈ $1,050)
    universe: {
      // 22 = MAX_ROSTER_SIZE in 1933 (25 for the first two games): 11 one-platoon starters and 11 backups.
      roster: { QB: 3, RB: 7, OL: 8, TE: 4 },
      hasGms: true,
      buffer: { players: 0.3, coaches: 0.5, gms: 0.5 },
    },
    takeover: {
      // The 1933 NFL: Giants and Brooklyn (New York), Bears and Cardinals (Chicago), Boston, Philadelphia,
      // Pittsburgh, Portsmouth, Green Bay and Cincinnati.
      slots: [
        'new-york-ny', 'new-york-ny', 'chicago-il', 'chicago-il', 'boston-ma', 'philadelphia-pa', 'pittsburgh-pa',
        'portsmouth-oh', 'green-bay-wi', 'cincinnati-oh',
      ],
      // Soon-to-be NFL cities (Detroit 1934, Cleveland 1937, Washington 1937, Los Angeles 1946, Baltimore 1950)
      // and other 1920s-1930s NFL towns.
      candidates: [
        'detroit-mi', 'cleveland-oh', 'st-louis-mo', 'washington-dc', 'providence-ri', 'los-angeles-ca', 'baltimore-md',
        'milwaukee-wi', 'buffalo-ny', 'minneapolis-mn', 'kansas-city-mo', 'columbus-oh',
      ],
      establishedYears: [1920, 1933],
      // Rented ballparks: about 8,000 (Portsmouth's Universal Stadium) to 55,000 (the Polo Grounds).
      stadiumCapacity: { min: 8_000, max: 55_000 },
      // League fans were few (9%), so the scale is lower: New York reaches the Polo Grounds, Chicago Wrigley Field.
      stadiumFans: { low: 50_000, high: 1_000_000 },
      roofScale: 0,
      // PROVISIONAL: 1933 point differentials ran from −12.8 (Pittsburgh) to +10.2 (Giants) a game.
      rosterSpread: 1,
      // No league-wide media deal yet: local radio only (the first league radio rights came later).
      media: [],
    },
  },
  {
    // An existing league like 1983 and 2026 (Jeff, Dec 12), under the 1966 rulebook (Rules Catalog
    // Draft 21) and baselines (Gameplay Baselines Draft 14). The NFL (15 teams) and the AFL (9)
    // are modelled as one league under NFL rules. Setup: claude/Super Bowl Era - Setup and Calibration.md.
    year: 1966,
    title: 'Super Bowl Era',
    blurb: 'Two rival leagues have agreed to merge, and the first Super Bowl is coming. Pro football is about to become the national game.',
    leagueName: 'The League',
    teams: { default: 24, min: 16, max: 28 },
    cityIds: [],
    initialCapital: 4_000_000, // PROVISIONAL: 2026's $60M scaled by national earnings ($72,800 → $4,938)
    universe: {
      // 40 = MAX_ROSTER_SIZE in 1966. The buffer stands in for taxi squads and street free agents.
      roster: { QB: 3, RB: 4, WR: 4, TE: 2, OL: 6, DL: 4, EDGE: 3, LB: 5, DB: 7, K: 1, P: 1 },
      hasGms: true,
      buffer: { players: 0.4, coaches: 0.5, gms: 0.5 },
    },
    takeover: {
      // The 1966 NFL's 15 and AFL's 9 franchise cities: New York twice (Giants, Jets); San Francisco
      // and Oakland are separate cities in the Bay Area market.
      slots: [
        'new-york-ny', 'new-york-ny', 'chicago-il', 'los-angeles-ca', 'philadelphia-pa', 'detroit-mi', 'boston-ma',
        'san-francisco-ca', 'oakland-ca', 'washington-dc', 'cleveland-oh', 'baltimore-md', 'pittsburgh-pa', 'st-louis-mo',
        'houston-tx', 'minneapolis-mn', 'dallas-tx', 'buffalo-ny', 'kansas-city-mo', 'atlanta-ga', 'san-diego-ca',
        'miami-fl', 'denver-co', 'green-bay-wi',
      ],
      // Later expansion and relocation cities.
      candidates: [
        'new-orleans-la', 'cincinnati-oh', 'seattle-wa', 'tampa-fl', 'milwaukee-wi', 'phoenix-az', 'memphis-tn',
        'birmingham-al', 'portland-or', 'indianapolis-in', 'jacksonville-fl', 'louisville-ky', 'columbus-oh',
        'charlotte-nc', 'san-antonio-tx', 'oklahoma-city-ok',
      ],
      establishedYears: [1920, 1966],
      // 1966 stadiums held about 35,000 (Fenway Park, the Patriots' home) to 90,000 (LA Coliseum).
      stadiumCapacity: { min: 35_000, max: 90_000 },
      // Only the Astrodome (1965) had a roof in 1966: about one dome in 24 teams.
      roofScale: 0.15,
      // 1966 teams ran from −17 (Giants) to +15 (Packers) points a game: a true spread of about 7.6.
      rosterSpread: 1.5,
      // The NFL's CBS deal (1966–1967) and network radio; no cable or streaming deals yet.
      media: [
        { category: 'radio', exclusive: false, endsIn: 2, duration: 3 },
        { category: 'television', exclusive: true, endsIn: 1, duration: 2 },
      ],
    },
  },
  {
    // An existing league like 2026 (Jeff, Dec 12), under the 1983 rulebook (Rules Catalog Draft 20) and
    // baselines (Gameplay Baselines Draft 12). Setup: claude/Start of the Modern Era - Setup and Calibration.md.
    year: 1983,
    title: 'Start of the Modern Era',
    blurb: 'The 1983 QB Draft along with the rise of the West Coast Offense starts the NFL as we know it',
    leagueName: 'The League',
    teams: { default: 28, min: 24, max: 32 },
    // The pickable franchise metros (each once); the takeover slots say how many teams each holds.
    cityIds: [],
    initialCapital: 12_500_000, // PROVISIONAL: 2026's $60M scaled by national earnings ($72,800 → $15,240)
    universe: {
      // 49 = MAX_ROSTER_SIZE in 1983. The buffer stands in for practice squads and street free agents.
      roster: { QB: 3, RB: 4, WR: 5, TE: 3, OL: 8, DL: 5, EDGE: 4, LB: 6, DB: 9, K: 1, P: 1 },
      hasGms: true,
      buffer: { players: 0.4, coaches: 0.5, gms: 0.5 },
    },
    takeover: {
      // The 1983 NFL's 26 franchise metros, New York and Los Angeles twice (28 slots).
      slots: [
        'new-york-ny', 'new-york-ny', 'los-angeles-ca', 'los-angeles-ca', 'chicago-il', 'philadelphia-pa', 'detroit-mi',
        'boston-ma', 'washington-dc', 'san-francisco-ca', 'dallas-tx', 'houston-tx', 'miami-fl', 'cleveland-oh',
        'pittsburgh-pa', 'st-louis-mo', 'baltimore-md', 'atlanta-ga', 'minneapolis-mn', 'seattle-wa', 'san-diego-ca',
        'denver-co', 'tampa-fl', 'cincinnati-oh', 'kansas-city-mo', 'buffalo-ny', 'new-orleans-la', 'green-bay-wi',
      ],
      // Later expansion and relocation cities, plus 1980s USFL markets.
      candidates: [
        'phoenix-az', 'oakland-ca', 'indianapolis-in', 'milwaukee-wi', 'portland-or', 'san-antonio-tx', 'sacramento-ca',
        'columbus-oh', 'hartford-ct', 'charlotte-nc', 'memphis-tn', 'louisville-ky', 'oklahoma-city-ok', 'nashville-tn',
        'birmingham-al', 'jacksonville-fl', 'orlando-fl',
      ],
      establishedYears: [1920, 1976],
      // 1983 stadiums held about 50,000 (Astrodome) to 80,000 (Silverdome).
      stadiumCapacity: { min: 50_000, max: 80_000 },
      // 1983's true spread was about 4 points a game; the engine floors near 6.6 even at 0 (see the 1966 doc).
      rosterSpread: 0, // even dealing: with real stars about (Jeff, Dec 28) a random deal made the league too lopsided (was 0.5)
      // The 1982 network TV deal (1982–1986) and network radio; no cable or streaming deals yet.
      media: [
        { category: 'radio', exclusive: false, endsIn: 2, duration: 4 },
        { category: 'television', exclusive: true, endsIn: 3, duration: 5 },
      ],
    },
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
      stadiumCapacity: { min: 61_000, max: 82_000 },
      // 2025's true spread was about 5 points a game (salary-cap parity).
      rosterSpread: 0, // even dealing: with real stars about (Jeff, Dec 28) a random deal made the league too lopsided (was 0.5)
      // Staggered expiries: the first league decision in year 3, the big one in year 4.
      media: [
        { category: 'radio', exclusive: false, endsIn: 2, duration: 6 },
        { category: 'television', exclusive: true, endsIn: 3, duration: 7 },
        { category: 'cable', exclusive: true, endsIn: 4, duration: 8 },
        { category: 'streaming', exclusive: true, endsIn: 5, duration: 6 },
      ],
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
