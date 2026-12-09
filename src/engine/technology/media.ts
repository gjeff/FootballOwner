import { CATEGORY_MEDIUM, LIVE_PREFERENCE, NEWSPAPER_ACCESS } from '@/data/technology'
import type { FanLevel } from '@/data/popularity'
import { ELECTRONIC_MEDIA, type AudienceReach, type MediaAccess, type MediaCategory, type TechnologyState } from '@/types/technology'
import { interpolate } from '../util/interpolate'

// Communications & Media (T&I §5): how many people could follow football through each medium.
// Accessibility is potential reach; agreements decide whether a medium actually carries games.

type TechView = { technology: TechnologyState }

/** The fan levels an agreement of each reach covers. League agreements are national. */
export const TIER_REACH: Record<AudienceReach, FanLevel[]> = {
  local: ['metro'],
  regional: ['metro', 'market'],
  national: ['metro', 'market', 'national'],
}

export const noAccess = (): MediaAccess =>
  Object.fromEntries(ELECTRONIC_MEDIA.map((m) => [m, 0])) as MediaAccess

/** Newspaper Accessibility from the era curve (T&I §5.5). Not stored. */
export const newspaperAccess = (year: number) => interpolate(NEWSPAPER_ACCESS, year, 0)

/** Stored electronic accessibility for a year the game has reached; the current values for anything later. */
export function accessFor(tech: TechnologyState, year: number): MediaAccess {
  if (year >= tech.year) return tech.access
  return tech.history.find((r) => r.year === year)?.access ?? tech.history[0]?.access ?? tech.access
}

/** The accessibility that applies to a media agreement type, 0-1 (T&I §5.8). */
export function mediumAccessibility(s: TechView, category: MediaCategory, year: number): number {
  const medium = CATEGORY_MEDIUM[category]
  return medium === 'newspaper' ? newspaperAccess(year) : accessFor(s.technology, year)[medium]
}

export interface ReachEntry<K extends string> {
  id: K
  /** Effective reach: accessibility where the medium has coverage, 0 where it doesn't. */
  reach: number
}

/**
 * Best-available-medium allocation (T&I §5.10–5.11). Entries come in order of preference; each
 * gets only the reach the ones before it didn't already cover. Assumes the populations nest,
 * which is the intended approximation; never assumes the reaches come in any numerical order.
 */
export function exclusiveReach<K extends string>(
  entries: ReachEntry<K>[],
): { exclusive: Record<K, number>; total: number } {
  const exclusive = {} as Record<K, number>
  let covered = 0
  for (const e of entries) {
    exclusive[e.id] = Math.max(0, e.reach - covered)
    covered = Math.max(covered, e.reach)
  }
  return { exclusive, total: covered }
}

/** What carries a franchise's games: its own agreements, plus the league's (always national). */
export interface Coverage {
  category: MediaCategory
  reach: AudienceReach
}

/**
 * Live broadcast reach by tier for one franchise's games (T&I §5.9–5.11). Worked out per tier,
 * because a local agreement only covers the metro. Several agreements on one medium take the
 * widest coverage, never the sum. Shares of each tier's population.
 *
 * Not consumed yet: Game Week audience allocation will use it once Gameplay exists.
 */
export function broadcastReach(
  s: TechView,
  coverage: Coverage[],
  year: number,
): Record<FanLevel, { byMedium: Partial<Record<MediaCategory, number>>; total: number }> {
  const out = {} as Record<
    FanLevel,
    { byMedium: Partial<Record<MediaCategory, number>>; total: number }
  >
  for (const level of ['metro', 'market', 'national'] as FanLevel[]) {
    const covered = new Set(
      coverage.filter((c) => TIER_REACH[c.reach].includes(level)).map((c) => c.category),
    )
    const entries = LIVE_PREFERENCE.map((id) => ({
      id,
      reach: covered.has(id) ? mediumAccessibility(s, id, year) : 0,
    }))
    const { exclusive, total } = exclusiveReach(entries)
    out[level] = { byMedium: exclusive, total }
  }
  return out
}
