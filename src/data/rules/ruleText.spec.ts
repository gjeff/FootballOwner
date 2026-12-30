import { describe, expect, it } from 'vitest'
import { RULE_CATALOG } from './catalog'
import { MONEY_TEXT } from './moneyText'
import { RULE_TEXT } from './ruleText'

describe('How it works (Jeff, Dec 30)', () => {
  it('explains every rule the owner can set, and every choice of the ones with options', () => {
    for (const d of RULE_CATALOG.filter((r) => r.control === 'direct')) {
      const text = MONEY_TEXT[d.id] ?? RULE_TEXT[d.id]
      expect(text?.about.length, d.id).toBeGreaterThan(0)
      if (d.kind === 'options') expect(Object.keys(text!.options ?? {}).sort(), d.id).toEqual([...d.options].sort())
    }
  })
})
