// The flat map of the lower 48 that the Relocation screen draws (Jeff, Dec 31): 975 x 610 units,
// the same equal-area projection as the shapes in data/world/usMap.json (tools/gen_us_map.mjs).

export const MAP_WIDTH = 975
export const MAP_HEIGHT = 610

const RAD = Math.PI / 180
const s0 = Math.sin(29.5 * RAD)
const n = (s0 + Math.sin(45.5 * RAD)) / 2
const c = 1 + s0 * (2 * n - s0)
const r0 = Math.sqrt(c) / n
const flat = (lon: number, lat: number) => {
  const r = Math.sqrt(c - 2 * n * Math.sin(lat)) / n
  return [r * Math.sin(lon * n), r0 - r * Math.cos(lon * n)] as const
}
const [cx, cy] = flat(-0.6 * RAD, 38.7 * RAD)

export function project(lat: number, lon: number): { x: number; y: number } {
  const [x, y] = flat((lon + 96) * RAD, lat * RAD)
  return { x: 487.5 + 1300 * (x - cx), y: 305 - 1300 * (y - cy) }
}
