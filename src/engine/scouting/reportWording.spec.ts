import { describe, expect, it } from 'vitest'
import type { OrganizationView, Perception } from '@/types/scouting'
import { reportText } from './rosterView'

const perc: Perception = { pass: 60, run: 60, character: 50, certainty: 60, level: 2, bias: { pass: 0, run: 0, character: 0 }, date: '2026-07-01', strengths: ['speed', 'catching'], weakness: 'strength' }
const view: OrganizationView = { durability: 60, medicalCertainty: 60 }
const OURS = /brought him in|We value|Gives us|We lean on|We're still working|We'd like more|practice field/

describe('reports on players who aren\'t on the roster (Jeff, Dec 30)', () => {
  it('never read as if he were ours, while our own players\' still do', () => {
    const texts = (own: boolean) => (['coach', 'gm', 'scout'] as const).flatMap((who) => Array.from({ length: 60 }, (_, i) => reportText(who, perc, view, `p${i}`, false, own)))
    expect(texts(false).filter((t) => OURS.test(t))).toEqual([])
    expect(texts(true).some((t) => /brought him in/.test(t))).toBe(true)
  })
})
