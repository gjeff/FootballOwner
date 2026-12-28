/** Game presentation speeds: Slow (half speed, to read the highlights; Jeff, Dec 28), 1x, 2x and 4x. */
export const GAME_SPEEDS = [0.5, 1, 2, 4] as const
export type GameSpeed = (typeof GAME_SPEEDS)[number]

export interface Settings {
  seenHelp: string[]
  /** Game presentation speed, kept between games (Design §6, proposed). */
  gameSpeed: GameSpeed
  /** Developer tools in the game, if chosen either way (stores/devMode). */
  developerTools: boolean | null
}

const KEY = 'football-owner-settings'

// Async on purpose, so it can move to Capacitor Preferences later without touching callers.
export const settingsStorage = {
  async load(): Promise<Settings> {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Settings>
        return { seenHelp: parsed.seenHelp ?? [], gameSpeed: GAME_SPEEDS.find((x) => x === parsed.gameSpeed) ?? 1, developerTools: parsed.developerTools ?? null }
      }
    } catch {
      /* fall through to defaults */
    }
    return { seenHelp: [], gameSpeed: 1, developerTools: null }
  },

  /** Merges into what is stored, so each caller only writes its own settings. */
  async save(patch: Partial<Settings>): Promise<void> {
    localStorage.setItem(KEY, JSON.stringify({ ...(await this.load()), ...patch }))
  },
}
