// DEV ONLY: real pro football money to tune against (looked up Jan 1, 2027). Per team, in that
// year's dollars. Good records are rare before the 1980s, so the older ones are single clubs or
// rough ranges; `note` says what each one is.

export type RealKey = 'revenue' | 'media' | 'averagePay' | 'payroll' | 'playerShare' | 'margin' | 'value' | 'price' | 'attendance'
export interface RealFigure { key: RealKey; year: number; value: number; note: string }

export const REAL_FIGURES: RealFigure[] = [
  { key: 'attendance', year: 1895, value: 2_000, note: '1,000-3,000 in the 1890s (your decade averages)' },
  { key: 'margin', year: 1892, value: 0, note: 'your goal: close to breaking even in the first five years' },
  { key: 'attendance', year: 1925, value: 7_500, note: '5,000-10,000 in the 1920s (your decade averages)' },
  { key: 'averagePay', year: 1925, value: 1_500, note: '$100-200 a game, about ten games' },
  { key: 'attendance', year: 1935, value: 17_500, note: '15,000-20,000 in the 1930s (your decade averages)' },
  { key: 'price', year: 1933, value: 1.9, note: 'just under $2 in the early 1930s' },
  { key: 'averagePay', year: 1933, value: 1_800, note: '$100-200 a game, about twelve games' },
  { key: 'revenue', year: 1934, value: 100_000, note: 'Packers, a small city, took in $99,586 in 1934' },
  { key: 'margin', year: 1933, value: 0, note: 'even the champion Bears lost $18,000 in 1932' },
  { key: 'attendance', year: 1966, value: 50_000, note: '45,000-54,000 in the 1960s (your decade averages)' },
  { key: 'media', year: 1966, value: 1_250_000, note: 'CBS paid the NFL $18.8M for 15 teams' },
  { key: 'revenue', year: 1966, value: 3_600_000, note: 'ESTIMATE: radio and TV were 34.4% of a team\'s revenue' },
  { key: 'averagePay', year: 1970, value: 23_000, note: '1970' },
  { key: 'averagePay', year: 1977, value: 55_000, note: '1977' },
  { key: 'averagePay', year: 1980, value: 78_700, note: '1980' },
  { key: 'revenue', year: 1983, value: 23_100_000, note: 'players\' union figure' },
  { key: 'media', year: 1983, value: 14_200_000, note: 'average of the 1982-86 TV deals' },
  { key: 'averagePay', year: 1983, value: 130_000, note: '$112,000 (union, base pay) to $153,000' },
  { key: 'price', year: 1982, value: 12.5, note: '$10.50, with many clubs going to as much as $15' },
  { key: 'attendance', year: 1983, value: 60_000, note: '59,000-61,000 (your decade averages)' },
  { key: 'averagePay', year: 2000, value: 1_116_100, note: '2000' },
  { key: 'value', year: 2000, value: 423_000_000, note: 'Forbes average' },
  { key: 'revenue', year: 2004, value: 166_000_000, note: '$5.3B for 32 teams (Forbes)' },
  { key: 'margin', year: 2004, value: 0.16, note: 'Forbes: operating income, before interest and taxes' },
  { key: 'revenue', year: 2025, value: 720_000_000, note: 'Packers $719M' },
  { key: 'media', year: 2025, value: 450_000_000, note: 'national money shared per team: TV and league sponsors' },
  { key: 'payroll', year: 2026, value: 301_200_000, note: 'salary cap' },
  { key: 'playerShare', year: 2025, value: 0.45, note: '45-48%' },
  { key: 'margin', year: 2025, value: 0.12, note: '8-15%; Packers 11.6%' },
  { key: 'value', year: 2026, value: 7_100_000_000, note: 'Sportico average' },
  { key: 'price', year: 2024, value: 136, note: 'Team Marketing Report' },
  { key: 'attendance', year: 2025, value: 69_000, note: '2025 average' },
]

/** The nearest real figure within a few years. */
export function realNear(key: RealKey, year: number, within = 6): RealFigure | null {
  const near = REAL_FIGURES.filter((f) => f.key === key && Math.abs(f.year - year) <= within)
  return near.sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))[0] ?? null
}
