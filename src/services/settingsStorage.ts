export interface Settings {
  seenHelp: string[]
  /** Game presentation speed (1x, 2x or 4x), kept between games (Design §6, proposed). */
  gameSpeed: 1 | 2 | 4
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
        return { seenHelp: parsed.seenHelp ?? [], gameSpeed: SPEEDS.find((x) => x === parsed.gameSpeed) ?? 1 }
      }
    } catch {
      /* fall through to defaults */
    }
    return { seenHelp: [], gameSpeed: 1 }
  },

  /** Merges into what is stored, so each caller only writes its own settings. */
  async save(patch: Partial<Settings>): Promise<void> {
    localStorage.setItem(KEY, JSON.stringify({ ...(await this.load()), ...patch }))
  },
}
