/**
 * Light on a face (Jeff, Dec 15): as if from a lamp up and to the left, in a lit (lighter)
 * shade of his team's color, so a dark-haired face shows against the black. A near-black main
 * color lights with the accent instead. As CSS variables, strongest first.
 */
const LIGHT_MIX = 0.45
export function teamWash(c: { primary: string; accent: string }): Record<string, string> {
  const rgb = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255] as const
  }
  const [r0, g0, b0] = rgb(c.primary)
  const base = 0.299 * r0 + 0.587 * g0 + 0.114 * b0 < 40 ? rgb(c.accent) : [r0, g0, b0]
  const lit = '#' + base.map((x) => Math.round(x + (255 - x) * LIGHT_MIX).toString(16).padStart(2, '0')).join('')
  return { '--wash-a': `${lit}cc`, '--wash-b': `${lit}80`, '--wash-c': `${lit}2e` }
}
