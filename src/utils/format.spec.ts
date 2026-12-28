import { describe, expect, it } from 'vitest'
import { formatMoney, formatSalary, formatSignedMoney } from './format'

describe('money', () => {
  it('keeps every dollar while amounts are small, then about three figures', () => {
    expect([0, 734, 8_283, 45_210].map((v) => formatMoney(v))).toEqual(['$0', '$734', '$8,283', '$45,210'])
    expect([255_373, 271_900, 1_200_000, 12_345_678, 187_749_559, 2_400_000_000].map((v) => formatMoney(v))).toEqual(['$255K', '$272K', '$1.2M', '$12.3M', '$188M', '$2.4B'])
  })
  it('shortens salaries sooner', () => {
    expect([8_283, 35_954, 120_400].map(formatSalary)).toEqual(['$8,283', '$36K', '$120K'])
  })
  it('never rounds up into the wrong unit', () => {
    expect([99_960, 999_700, 999_960_000].map(formatSalary)).toEqual(['$100K', '$1M', '$1B'])
  })
  it('keeps signs and cents', () => {
    expect(formatMoney(-108_000)).toBe('-$108K')
    expect(formatSignedMoney(1_200)).toBe('+$1,200')
    expect(formatMoney(3.5, { cents: true })).toBe('$3.50')
  })
})
