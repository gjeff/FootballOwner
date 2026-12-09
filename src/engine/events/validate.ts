import type { ActionDefinition, EventCatalog, RequirementDefinition, VariableDefinition } from '@/types/events'
import { PHASES } from '@/types/game'
import { ACTIONS, REQUIREMENTS } from './functions'
import { BUILT_IN_SOURCES } from './variables'

// Catalog validation (Events & News §35.4). Run by the tests on the bundled files, and meant
// for any catalog downloaded later, before it replaces the bundled one. Returns problems;
// empty means valid.

const TEMPLATE_ROOTS = new Set(['target', 'game', 'league', 'labor', 'economy', 'event', 'ctx', 'var'])

export function validateCatalog(c: EventCatalog): string[] {
  const out: string[] = []
  const ids = new Set<string>()
  const defIds = new Set(c.definitions.map((d) => d.id))
  const dup = (id: string, label: string) => {
    if (ids.has(id)) out.push(`${label}: duplicate id ${id}`)
    ids.add(id)
  }

  const checkRequirements = (label: string, list: RequirementDefinition[] | undefined) => {
    for (const r of list ?? []) {
      if (!REQUIREMENTS[r.checkFunction]) out.push(`${label}: unknown requirement function ${r.checkFunction}`)
      if (!Array.isArray(r.parameterList)) out.push(`${label}: ${r.checkFunction} needs a parameterList`)
      if (r.checkFunction === 'hasCompletedEvent' || r.checkFunction === 'hasInnovation') {
        const id = r.parameterList?.[0]
        if (typeof id === 'string' && !defIds.has(id)) out.push(`${label}: ${r.checkFunction} refers to unknown event ${id}`)
      }
    }
  }
  const checkActions = (label: string, list: ActionDefinition[] | undefined) => {
    for (const a of list ?? []) {
      if (!ACTIONS[a.actionFunction]) out.push(`${label}: unknown action function ${a.actionFunction}`)
      if (!Array.isArray(a.parameterList)) out.push(`${label}: ${a.actionFunction} needs a parameterList`)
    }
  }
  const checkPhases = (label: string, phases: string[] | undefined) => {
    for (const p of phases ?? []) if (!(PHASES as readonly string[]).includes(p)) out.push(`${label}: unknown phase ${p}`)
  }
  const checkVariables = (label: string, list: VariableDefinition[] | undefined) => {
    for (const v of list ?? []) if (!BUILT_IN_SOURCES.includes(v.source) && !c.variables[v.source]) out.push(`${label}: unknown variable source ${v.source}`)
  }
  const checkTemplates = (label: string, templates: (string | undefined)[], vars: VariableDefinition[] | undefined) => {
    const names = new Set((vars ?? []).map((v) => v.name))
    for (const t of templates) {
      for (const m of t?.matchAll(/\|([^|]+)\|/g) ?? []) {
        const root = m[1]!.split('.')[0]!
        if (!TEMPLATE_ROOTS.has(root) && !names.has(root)) out.push(`${label}: template uses unknown variable |${m[1]}|`)
      }
    }
  }
  const checkSeverity = (label: string, r: [number, number] | undefined) => {
    if (!r || r.length !== 2 || r[0] > r[1] || r[0] < 0 || r[1] > 100) out.push(`${label}: invalid severity range`)
  }

  for (const d of c.definitions) {
    const label = `event ${d.id}`
    dup(d.id, label)
    if (!d.eventType || !d.triggerType) out.push(`${label}: needs eventType and triggerType`)
    if (d.triggerType === 'Scheduled' && d.historicalYear === undefined) out.push(`${label}: Scheduled needs historicalYear`)
    if (d.triggerType === 'Triggered') {
      const t = d.triggerData
      if (!t?.triggerEventId && !t?.triggerSignal) out.push(`${label}: Triggered needs triggerEventId or triggerSignal`)
      if (t?.triggerEventId && !defIds.has(t.triggerEventId)) out.push(`${label}: triggered by unknown event ${t.triggerEventId}`)
    }
    if ((d.triggerType === 'Random' || d.triggerType === 'Triggered') && d.frequencyPerYear === undefined) out.push(`${label}: needs frequencyPerYear`)
    checkPhases(label, d.phaseAllowed)
    checkRequirements(label, d.requirementsList)
    checkRequirements(label, d.continuationRequirementsList)
    for (const f of d.frequencyModifiers ?? []) checkRequirements(label, f.requirementsList)
    checkActions(label, d.actionList)
    checkActions(label, d.conclusionActionList)
    for (const b of d.continuingActionList ?? []) {
      checkPhases(label, b.phaseAllowed)
      checkRequirements(label, b.requirementsList)
      checkActions(label, b.actionList)
    }
    checkVariables(label, d.variableList)
    checkTemplates(label, [...(d.headlines ?? []), ...(d.descriptions ?? []), d.consequenceDescription], d.variableList)
  }

  // Trigger chains must not loop back on themselves (§35.4).
  const after = new Map(c.definitions.map((d) => [d.id, d.triggerData?.triggerEventId]))
  for (const d of c.definitions) {
    const seen = new Set<string>()
    for (let id: string | undefined = d.id; id; id = after.get(id)) {
      if (seen.has(id)) {
        out.push(`event ${d.id}: circular trigger chain`)
        break
      }
      seen.add(id)
    }
  }

  for (const p of c.profiles) {
    const label = `profile ${p.id}`
    dup(p.id, label)
    checkSeverity(label, p.severityRange)
    if (!(p.referencePopulation > 0)) out.push(`${label}: referencePopulation must be positive`)
    checkPhases(label, p.phaseAllowed)
    checkRequirements(label, p.requirementsList)
  }

  for (const st of c.stories) {
    const label = `story ${st.id}`
    dup(st.id, label)
    checkSeverity(label, st.severityRange)
    if (!st.headlines?.length || !st.descriptions?.length) out.push(`${label}: needs headlines and descriptions`)
    checkPhases(label, st.phaseAllowed)
    checkRequirements(label, st.requirementsList)
    checkActions(label, st.actionList)
    checkVariables(label, st.variableList)
    checkTemplates(label, [...st.headlines, ...st.descriptions, st.consequenceDescription], st.variableList)
    const fits = c.profiles.some(
      (p) => p.targetType === st.targetType && p.effectDirection === st.effectDirection && p.severityRange[0] <= st.severityRange[1] && st.severityRange[0] <= p.severityRange[1],
    )
    if (!fits) out.push(`${label}: no profile can ever select it`)
  }

  for (const [source, records] of Object.entries(c.variables)) {
    records.forEach((r, i) => {
      if (typeof r.name !== 'string') out.push(`variable ${source}[${i}]: needs a name`)
      checkRequirements(`variable ${source}[${i}]`, r.requires)
    })
  }
  return out
}
