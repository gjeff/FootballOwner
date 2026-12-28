import { NAME_CHANGE_STORIES, NAME_LENGTH } from '@/data/playerNames'
import type { NewsItem } from '@/types/events'
import type { GameState } from '@/types/game'
import type { Player, PlayerLook } from '@/types/people'
import { phaseKey } from '../events/engine'
import { teamFullName } from '../league/teamNames'
import { keyedRng } from '../staff/staff'

// Edit Player (Jeff, Dec 28): the owner names and pictures any player as he likes, so he can
// recognize him later. Appearance only: the player's id, and everything about how he plays, stay.

const POSITION_WORDS: Record<Player['position'], string> = {
  QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'end', OL: 'lineman', DL: 'lineman', EDGE: 'end', LB: 'linebacker', DB: 'defensive back', K: 'kicker', P: 'punter',
}

/** A typed name, tidied: single spaces, no longer than fits the screens. */
export const cleanName = (text: string, part: keyof typeof NAME_LENGTH) => text.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH[part]).trim()

/** The tongue-in-cheek story of a new name. */
function nameStory(s: GameState, p: Player, was: Player): NewsItem {
  const team = s.franchises.find((f) => f.id === p.teamId)
  const n = s.events.news.length
  const story = keyedRng(p.id, p.firstName, p.lastName, s.clock.date).pick(NAME_CHANGE_STORIES)
  const words: Record<string, string> = {
    old: `${was.firstName} ${was.lastName}`, new: `${p.firstName} ${p.lastName}`, oldLast: was.lastName, newLast: p.lastName,
    pos: POSITION_WORDS[p.position], team: team ? teamFullName(team) : '',
  }
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_, k: string) => words[k] ?? '')
  return {
    id: `news-name-${p.id}-${s.clock.date}-${n}`,
    headline: fill(story.headline), description: fill(story.body),
    category: 'league', kind: 'NAME_CHANGE', light: true,
    ...(p.teamId ? { teamId: p.teamId } : {}),
    year: s.clock.leagueYear, phase: s.clock.phase, date: s.clock.date,
    display: 'normal', presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase), relevance: 20,
  }
}

export interface PlayerEdit {
  firstName: string
  lastName: string
  look: PlayerLook
}

/** Apply the owner's edit. A blank name keeps the old one; a new name makes the news, returned as `story`. */
export function editPlayer(s: GameState, playerId: string, edit: PlayerEdit): { state: GameState; story: NewsItem | null } {
  const was = s.players.find((p) => p.id === playerId)
  if (!was) return { state: s, story: null }
  const { look: _old, ...rest } = was
  const { face, hair, features, skin } = edit.look
  // Only what he changed.
  const look: PlayerLook = { ...(face ? { face } : {}), ...(hair ? { hair } : {}), ...(features ? { features } : {}), ...(skin ? { skin } : {}) }
  const now: Player = {
    ...rest,
    firstName: cleanName(edit.firstName, 'first') || was.firstName,
    lastName: cleanName(edit.lastName, 'last') || was.lastName,
    ...(Object.keys(look).length ? { look } : {}),
  }
  const renamed = now.firstName !== was.firstName || now.lastName !== was.lastName
  const story = renamed ? nameStory(s, now, was) : null
  const players = s.players.map((p) => (p.id === playerId ? now : p))
  return { state: { ...s, players, ...(story ? { events: { ...s.events, news: [story, ...s.events.news] } } : {}) }, story }
}
