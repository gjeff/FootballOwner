export interface Settings {
  seenHelp: string[]
  /** Game presentation speed (1x, 2x or 4x), kept between games (Design §6, proposed). */
  gameSpeed: 1 | 2 | 4
  /** Developer tools in the game, if chosen either way (stores/devMode). */
  developerTools: boolean | null
}

const SPEEDS = [1, 2, 4] as const

const KEY = 'football-owner-settings'

// Async on purpose, so it can move to Capacitor Preferences later without touching callers.
export const settingsStorage = {
  async load(): Promise<Settings> {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Settings>
        return { seenHelp: parsed.seenHelp ?? [], gameSpeed: SPEEDS.find((x) => x === parsed.gameSpeed) ?? 1, developerTools: parsed.developerTools ?? null }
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
