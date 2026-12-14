import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { foundingIssues, foundingRuleView, foundingRulebook } from './founding'

// A new league's own starting rules (Jeff, Dec 14).

const options = (year: number) => buildOptions('normal', getEra(year))

describe('starting rules for a new league', () => {
  it('may go past the yearly limit, but not past what has been discovered', () => {
    const view = foundingRuleView(1890, options(1890).events, 6)
    // 110 → 100 yards is more than a year's change, fine before the first season; the kickoff
    // must still fit the shorter field.
    expect(foundingIssues(view, { FIELD_LENGTH: 100 }).map((i) => i.ruleId)).toEqual(['KICKOFF_LOCATION'])
    expect(foundingIssues(view, { FIELD_LENGTH: 100, KICKOFF_LOCATION: 30 })).toEqual([])
    // The forward pass hasn't been discovered in 1890.
    expect(foundingIssues(view, { FORWARD_PASS_ALLOWED: true }).length).toBeGreaterThan(0)
    const book = foundingRulebook(view, { FIELD_LENGTH: 100, KICKOFF_LOCATION: 30, FORWARD_PASS_ALLOWED: true })
    expect(book).toMatchObject({ FIELD_LENGTH: 100, KICKOFF_LOCATION: 30 })
    expect(book.FORWARD_PASS_ALLOWED).toBe(false)
  })

  it('starts the league with them, and only a new league', () => {
    const base = { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: options(1890), startingRules: { FIELD_LENGTH: 100, KICKOFF_LOCATION: 30 } }
    expect(createNewGame(base, 4).rules.enacted.FIELD_LENGTH).toBe(100)
    expect(createNewGame({ ...base, startingRules: {} }, 4).rules.enacted.FIELD_LENGTH).toBe(110)
  }, 120000)
})
