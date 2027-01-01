import { runFinanceLab, type FinanceLabConfig, type FinanceYear } from './financeLab'

// One league of the Financial Simulation, off the screen's thread. Numbers changed for a run live
// and die with the worker.

export type FinanceLabMessage = { year: FinanceYear } | { done: true } | { error: string }
const say = (m: FinanceLabMessage) => postMessage(m)

onmessage = (e: MessageEvent<FinanceLabConfig>) => {
  try {
    for (const year of runFinanceLab(e.data)) say({ year })
    say({ done: true })
  } catch (x) {
    say({ error: x instanceof Error ? `${x.message}` : String(x) })
  }
}
