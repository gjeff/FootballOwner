/** "$425,000", "$2.8M", "-$108,000". Whole dollars unless `cents` is set. */
export function formatMoney(value: number, opts: { cents?: boolean } = {}): string {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${sign}$${trim((abs / 1e9).toFixed(1))}B`
  if (abs >= 1e6) return `${sign}$${trim((abs / 1e6).toFixed(1))}M`
  const digits = opts.cents ? 2 : 0
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/** "+$1,200" / "-$300": for variances. */
export const formatSignedMoney = (value: number) => (value > 0 ? '+' : '') + formatMoney(value)

export const formatPercent = (fraction: number, digits = 0) => `${(fraction * 100).toFixed(digits)}%`

export const formatNumber = (value: number) => Math.round(value).toLocaleString('en-US')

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
