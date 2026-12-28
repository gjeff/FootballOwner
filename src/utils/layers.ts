// Popups that can open over one another (the Player Card, trade and extension results, the roster
// preview; Jeff, Dec 28): each takes the next layer as it opens, so the newest is always in front.
// Escape closes the front one. Below the Working overlay (100).
const BASE = 50
const STEP = 3
const open: { id: string; layer: number; close: () => void }[] = []

/** A layer for a popup that is opening, and how to close it. Opening one that is already open brings it to the front. */
export function raiseLayer(id: string, close: () => void): number {
  dropLayer(id)
  const layer = (open.at(-1)?.layer ?? BASE) + STEP
  open.push({ id, layer, close })
  return layer
}
export function dropLayer(id: string) {
  const i = open.findIndex((x) => x.id === id)
  if (i >= 0) open.splice(i, 1)
}
/** Whether the popup on this layer is the front one: only it answers the keyboard. */
export const isFront = (layer: number) => open.at(-1)?.layer === layer

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') open.at(-1)?.close()
  })
}
