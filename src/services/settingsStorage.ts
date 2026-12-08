export interface Settings {
  seenHelp: string[]
}

const KEY = 'football-owner-settings'

// Async on purpose, so it can move to Capacitor Preferences later without touching callers.
export const settingsStorage = {
  async load(): Promise<Settings> {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Settings>
        return { seenHelp: parsed.seenHelp ?? [] }
      }
    } catch {
      /* fall through to defaults */
    }
    return { seenHelp: [] }
  },

  async save(settings: Settings): Promise<void> {
    localStorage.setItem(KEY, JSON.stringify(settings))
  },
}
