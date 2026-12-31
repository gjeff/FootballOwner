/**
 * "$8,283", "$272K", "$12.3M", "-$108K": whole dollars while amounts are small, about three figures
 * once they are not (Jeff, Dec 28). `cents` for ticket prices.
 */
export function formatMoney(value: number, opts: { cents?: boolean } = {}): string {
  return money(value, 100_000, opts.cents ? 2 : 0)
}

/** A salary or a price a player is judged at: shortened sooner, "$35.9K", since only about how much matters. */
export const formatSalary = (value: number) => money(value, 10_000, 0)

function money(value: number, shortenFrom: number, digits: number): string {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (Math.round(abs) >= shortenFrom) {
    // The unit it rounds to, so $999,700 is $1M and not $1000K.
    for (const [unit, name] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
      const n = abs / unit
      if (n >= 0.9995) return `${sign}$${trim(n >= 99.95 ? n.toFixed(0) : n.toFixed(1))}${name}`
    }
  }
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/** "+$1,200" / "-$300": for variances. */
export const formatSignedMoney = (value: number) => (value > 0 ? '+' : '') + formatMoney(value)

export const formatPercent = (fraction: number, digits = 0) => `${(fraction * 100).toFixed(digits)}%`

export const formatNumber = (value: number) => Math.round(value).toLocaleString('en-US')

/** "8,310", "46K", "2.1M": people and fans, where about how many is enough. */
export function compactNumber(n: number): string {
  const v = Math.abs(n)
  const text = v >= 999_500 ? `${trim((v / 1e6).toFixed(v >= 9.95e6 ? 0 : 1))}M` : v >= 9_950 ? `${Math.round(v / 1e3)}K` : v >= 1_000 ? formatNumber(Math.round(v / 10) * 10) : formatNumber(v)
  return n < 0 ? `-${text}` : text
}

const trim = (s: string) => s.replace(/\.0$/, '')

// AP-style month abbreviations: "Oct. 4, 1890".
const MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']

/**
 * "Oct. 4, 1890" from an ISO game date. A bare year ("1920") is shown as is, for records that
 * only know the year, and a month ("1927-05") as "May 1927". Pure string work: no time zones involved.
 */
export function formatDate(iso: string, opts: { year?: boolean } = {}): string {
  if (iso.length === 4) return iso
  if (iso.length === 7) return `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(0, 4)}`
  const text = `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`
  return opts.year === false ? text : `${text}, ${+iso.slice(0, 4)}`
}

/** "1st", "22nd", "13th". */
export const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
