import { getCity } from '@/data/cities'
import type { EventInstance, NewsCategory, TargetType } from '@/types/events'
import type { GameState, Phase } from '@/types/game'
import type { Period } from '../calendar/periods'
import type { Rng } from '../util/rng'

// Parameter references and text templates (Events & News §8.2, §9.5). One resolver serves
// requirements, actions, variables and templates. Processing works on a private copy of the
// parts of the game state events may change (events, people, teams, labor, the economy's
// current values), so actions may change those in place: if anything throws, the copy is
// discarded and the saved game is untouched (§10.4). Histories are not copied: never write them.

export interface NewsDraft {
  instanceId: string
  /** When it happened (ISO). Omitted: a random day within the phase. */
  date?: string
  definitionId: string
  headline: string
  description: string
  consequence?: string
  historicalComment?: string
  category: NewsCategory
  /**
   * Ticker emphasis (Draft 14): gameplay developments (innovations, rule discoveries) are
   * accented, real-life informational news with no gameplay effect is subdued. Absent: normal.
   */
  tone?: 'development' | 'info'
  /** A story from real football or world history: full stories say "News from Real Life". */
  fromRealLife?: boolean
  importance?: string
  teamId?: string
  severity: number
  /** Random off-field incidents compete for the routine budget; everything else is always shown. */
  random: boolean
  fame: number
}

export interface ExplicitRequest {
  definitionId: string
  context: Record<string, unknown>
}

export interface EventContext {
  s: GameState
  rng: Rng
  /** The span of simulated time being processed, and the phase it belongs to. */
  period: Period
  phase: Phase
  instance?: EventInstance
  target?: { type: TargetType; id: string }
  /** Player-facing consequence lines produced by actions for the current event. */
  consequences: string[]
  /** Follow-up events, processed after the current one (§31.5). */
  queue: ExplicitRequest[]
  signals: { signal: string; context: Record<string, unknown> }[]
  news: NewsDraft[]
}

const ROOTS = new Set(['game', 'league', 'labor', 'economy', 'target', 'event', 'var', 'ctx'])

export const isReference = (v: unknown): v is string => typeof v === 'string' && v.startsWith('$') && ROOTS.has(v.slice(1).split('.')[0]!)

const teamName = (s: GameState, teamId: string | null | undefined) => {
  const t = teamId ? s.franchises.find((x) => x.id === teamId) : undefined
  return t ? `${t.name} ${t.mascot}`.trim() : 'free agent'
}
const teamCity = (s: GameState, teamId: string | null | undefined) => {
  const t = teamId ? s.franchises.find((x) => x.id === teamId) : undefined
  return t ? getCity(t.cityId).name : ''
}

const ROLE_TITLES: Record<string, string> = { HC: 'head coach', OC: 'offensive coordinator', DC: 'defensive coordinator' }
export const POSITION_NAMES: Record<string, string> = {
  QB: 'quarterback', RB: 'back', EDGE: 'end', DB: 'defensive back', HB: 'halfback', FB: 'fullback', C: 'center', G: 'guard', T: 'tackle', E: 'end',
  WR: 'receiver', TE: 'tight end', OL: 'lineman', DL: 'lineman', LB: 'linebacker', CB: 'cornerback', S: 'safety', K: 'kicker', P: 'punter',
}

/** The entity a target reference points at, for writing. */
export function targetEntity(ctx: Pick<EventContext, 's' | 'target'>): Record<string, unknown> | undefined {
  const t = ctx.target
  if (!t) return undefined
  if (t.type === 'Player') return ctx.s.players.find((p) => p.id === t.id) as unknown as Record<string, unknown>
  if (t.type === 'Coach') return ctx.s.coaches.find((c) => c.id === t.id) as unknown as Record<string, unknown>
  if (t.type === 'Franchise') return ctx.s.franchises.find((x) => x.id === t.id) as unknown as Record<string, unknown>
  return undefined
}

/** Read-only properties derived for templates and requirements. */
function targetVirtual(ctx: Pick<EventContext, 's' | 'target'>, key: string): unknown {
  const t = ctx.target
  const e = targetEntity(ctx)
  if (!t || !e) return undefined
  const teamId = t.type === 'Franchise' ? t.id : (e.teamId as string | null)
  switch (key) {
    case 'name':
      return t.type === 'Franchise' ? teamName(ctx.s, t.id) : `${e.firstName} ${e.lastName}`
    case 'teamName':
      return teamName(ctx.s, teamId)
    case 'city':
      return teamCity(ctx.s, teamId)
    case 'role':
      return ROLE_TITLES[e.role as string] ?? 'coach'
    case 'position':
      return POSITION_NAMES[e.position as string] ?? e.position
    default:
      return undefined
  }
}

function rootObject(ctx: Pick<EventContext, 's' | 'target' | 'instance'>, root: string): Record<string, unknown> | undefined {
  const s = ctx.s as unknown as Record<string, unknown>
  switch (root) {
    case 'game':
      return s
    case 'league':
      return ctx.s.league as unknown as Record<string, unknown>
    case 'labor':
      return ctx.s.leagueFinances?.labor as unknown as Record<string, unknown> | undefined
    case 'economy':
      return ctx.s.economy as unknown as Record<string, unknown>
    case 'target':
      return targetEntity(ctx)
    case 'event':
      return ctx.instance as unknown as Record<string, unknown> | undefined
    case 'var':
      return ctx.instance?.vars as Record<string, unknown> | undefined
    case 'ctx':
      return ctx.instance?.data.context as Record<string, unknown> | undefined
  }
  return undefined
}

/** Value of a reference like "$target.fame" or "$league.teamCount". Undefined when absent. */
export function getRef(ctx: Pick<EventContext, 's' | 'target' | 'instance'>, ref: string): unknown {
  const [root, ...path] = ref.slice(1).split('.')
  if (root === 'target' && path.length === 1) {
    const v = targetVirtual(ctx, path[0]!)
    if (v !== undefined) return v
  }
  if (root === 'league' && path[0] === 'teamCount') return ctx.s.franchises.length
  let cur: unknown = rootObject(ctx, root!)
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[key]
  }
  return cur
}

/** Write through a reference. Throws when the destination doesn't exist (§10.4). */
export function setRef(ctx: Pick<EventContext, 's' | 'target' | 'instance'>, ref: string, value: unknown): void {
  if (!isReference(ref)) throw new Error(`Not a property reference: ${String(ref)}`)
  const [root, ...path] = ref.slice(1).split('.')
  const last = path.pop()
  let cur: unknown = rootObject(ctx, root!)
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') break
    cur = (cur as Record<string, unknown>)[key]
  }
  if (!last || cur === null || typeof cur !== 'object') throw new Error(`Cannot write to ${ref}`)
  ;(cur as Record<string, unknown>)[last] = value
}

/** Resolve references in a parameter list, leaving literals alone (arrays are resolved too). */
export function resolveParams(ctx: Pick<EventContext, 's' | 'target' | 'instance'>, params: unknown[]): unknown[] {
  return params.map((p) => (isReference(p) ? getRef(ctx, p) : Array.isArray(p) ? resolveParams(ctx, p) : p))
}

/** Whether a requirement can only be checked once a target and variables exist. */
export const dependsOnTarget = (params: unknown[]): boolean => /"\$(target|var)\./.test(JSON.stringify(params))

const titleCase = (text: string) => text.replace(/(^|[\s-])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())

/**
 * Fill |name|, |name.field|, |target.name| and |ctx.x| placeholders. Bare names are
 * variables. Anything unresolved is left visible, so a broken template is easy to spot.
 * Headlines capitalize what they substitute ("Angry Geese Invade Canton").
 */
export function render(ctx: Pick<EventContext, 's' | 'target' | 'instance'>, template: string, headline = false): string {
  return template.replace(/\|([^|]+)\|/g, (whole, body: string) => {
    const root = body.split('.')[0]!
    const value = getRef(ctx, ROOTS.has(root) ? `$${body}` : `$var.${body}`)
    const text = value && typeof value === 'object' && 'name' in value ? String((value as { name: unknown }).name) : value === undefined || value === null ? whole : String(value)
    return headline ? titleCase(text) : text
  })
}
