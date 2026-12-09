import { EVENT_CATALOG } from '@/data/events'
import { getCity } from '@/data/cities'
import type { VariableDefinition, VariableRecord } from '@/types/events'
import { getRef, type EventContext } from './context'
import { meets } from './functions'

// Variable Sources (Events & News §9). Picked once per Event Instance and kept with it, so an
// ongoing event never changes its details (§9.4).

const nameOf = (v: unknown) => (v && typeof v === 'object' && 'name' in v ? (v as { name: unknown }).name : v)

function builtIn(ctx: EventContext, def: VariableDefinition): unknown {
  const [a, b] = def.parameterList ?? []
  switch (def.source) {
    case 'randomInteger':
      return ctx.rng.int(Number(a ?? 1), Number(b ?? a ?? 10))
    case 'randomTeam': {
      const own = ctx.target ? (getRef(ctx, '$target.teamId') ?? (ctx.target.type === 'Franchise' ? ctx.target.id : undefined)) : undefined
      const teams = ctx.s.franchises.filter((t) => t.id !== own)
      if (!teams.length) return undefined
      const t = ctx.rng.pick(teams)
      return { name: `${t.name} ${t.mascot}`.trim(), city: getCity(t.cityId).name, id: t.id }
    }
  }
  return undefined
}

export const BUILT_IN_SOURCES = ['randomInteger', 'randomTeam']

export function resolveVariables(ctx: EventContext, list: VariableDefinition[] | undefined): boolean {
  for (const def of list ?? []) {
    const vars = ctx.instance!.vars
    if (BUILT_IN_SOURCES.includes(def.source)) {
      vars[def.name] = builtIn(ctx, def)
      if (vars[def.name] === undefined) return false
      continue
    }
    const excluded = new Set((def.exclude ?? []).map((ref) => nameOf(getRef(ctx, ref))))
    const records = (EVENT_CATALOG.variables[def.source] ?? []).filter(
      (r: VariableRecord) => !excluded.has(r.name) && meets(ctx, r.requires),
    )
    if (!records.length) return false
    const { requires: _r, weight: _w, ...picked } = ctx.rng.pickWeighted(records.map((r) => [r, r.weight ?? 1] as const))
    vars[def.name] = picked
  }
  return true
}
