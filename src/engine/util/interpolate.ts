export type Anchor = [year: number, value: number]

/** Linear between anchor years, held flat outside the range. */
export function interpolate(anchors: readonly Anchor[], year: number, fallback = 50): number {
  const sorted = [...anchors].sort((a, b) => a[0] - b[0])
  let prev: Anchor | undefined
  for (const point of sorted) {
    if (year <= point[0]) {
      if (!prev) return point[1]
      return prev[1] + ((point[1] - prev[1]) * (year - prev[0])) / (point[0] - prev[0])
    }
    prev = point
  }
  return prev ? prev[1] : fallback
}
