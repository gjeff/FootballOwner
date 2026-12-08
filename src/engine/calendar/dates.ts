// Calendar date helpers. Dates are ISO strings (YYYY-MM-DD), so they compare and sort as plain
// strings. All arithmetic is in UTC so time zones and daylight saving never shift a day.

const MS_PER_DAY = 86_400_000

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const isoDate = (year: number, monthDay: string) => `${String(year).padStart(4, '0')}-${monthDay}`
export const addDays = (iso: string, days: number) => fromUtc(toUtc(iso) + days * MS_PER_DAY)
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY)
export const yearOf = (iso: string) => +iso.slice(0, 4)
export const monthOf = (iso: string) => +iso.slice(5, 7)
export const monthDayOf = (iso: string) => iso.slice(5, 10)

export type DurationUnit = 'Days' | 'Weeks' | 'Months' | 'Years'

/** Calendar durations only. Games and Game Weeks are counted by the year plan. */
export function addDuration(iso: string, amount: number, unit: DurationUnit): string {
  if (unit === 'Days') return addDays(iso, amount)
  if (unit === 'Weeks') return addDays(iso, amount * 7)
  const d = new Date(toUtc(iso))
  if (unit === 'Months') d.setUTCMonth(d.getUTCMonth() + amount)
  else d.setUTCFullYear(d.getUTCFullYear() + amount)
  return fromUtc(d.getTime())
}
