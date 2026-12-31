<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MAP_LINES, type MapDot, type MapMarker } from '@/engine/relocation/map'
import { MAP_HEIGHT, MAP_WIDTH } from '@/engine/world/map'

// The country on a canvas (Jeff, Dec 31): drag, pinch, scroll or use the buttons to move about.
// People and football fans are bubbles: the size says how many, the color says growth, or how keen
// people are. While the whole country shows, a finger moving up or down scrolls the page as usual.

const props = defineProps<{
  dots: MapDot[]
  markers: MapMarker[]
  layer: 'people' | 'football' | null
  /** What growth and football interest are measured against. */
  nation: { growth: number; football: number }
}>()
const emit = defineEmits<{ pick: [id: string] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
const width = ref(360)
/** The country's own shape, unless the screen is too short for it (a phone on its side): then as tall as fits. */
const room = ref(Infinity)
const height = computed(() => Math.round(Math.min(width.value * (MAP_HEIGHT / MAP_WIDTH), room.value)))
const MAX_ZOOM = 14
/** Other places a club could go only show once there is room for them. */
const TOWNS_FROM = 2.6

/** Zoom 1 fits the country; x and y are the map point in the middle. */
const view = ref({ zoom: 1, x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 })
const fit = computed(() => Math.min(width.value / MAP_WIDTH, height.value / MAP_HEIGHT))
const scale = computed(() => fit.value * view.value.zoom)
const toX = (x: number) => (x - view.value.x) * scale.value + width.value / 2
const toY = (y: number) => (y - view.value.y) * scale.value + height.value / 2
function look(zoom: number, x: number, y: number) {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom))
  // Half of what shows, or the middle when there is room to spare.
  const [w, h] = [Math.min(MAP_WIDTH / 2, width.value / fit.value / z / 2), Math.min(MAP_HEIGHT / 2, height.value / fit.value / z / 2)]
  view.value = { zoom: z, x: Math.min(MAP_WIDTH - w, Math.max(w, x)), y: Math.min(MAP_HEIGHT - h, Math.max(h, y)) }
}
/** Zoom about a spot on the screen, which stays where it is. */
function zoomAt(factor: number, px = width.value / 2, py = height.value / 2) {
  const [mx, my] = [(px - width.value / 2) / scale.value + view.value.x, (py - height.value / 2) / scale.value + view.value.y]
  const z = Math.min(MAX_ZOOM, Math.max(1, view.value.zoom * factor))
  const k = fit.value * z
  look(z, mx - (px - width.value / 2) / k, my - (py - height.value / 2) / k)
}
/** Bring a city into the middle, close enough to see what is around it. */
function show(id: string, zoom = 4) {
  const m = props.markers.find((x) => x.id === id)
  if (m) look(Math.max(view.value.zoom, zoom), m.x, m.y)
}
defineExpose({ show, reset: () => look(1, 0, 0) })

// ---- Drawing ----

const land = new Path2D()
const borders = new Path2D()
for (const [path, lines] of [[land, MAP_LINES.land], [borders, MAP_LINES.borders]] as const) {
  for (const l of lines) for (let i = 0; i < l.length; i += 2) path[i ? 'lineTo' : 'moveTo'](l[i]!, l[i + 1]!)
}

type Rgb = [number, number, number]
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * Math.min(1, Math.max(0, t)))).join(',')
const FALL: Rgb = [90, 150, 235]
const EVEN: Rgb = [150, 150, 140]
const RISE: Rgb = [255, 150, 45]
const COLD: Rgb = [105, 110, 105]
const KEEN: Rgb = [95, 230, 105]
/** Growth against the country's own: blue is falling behind, orange is booming. */
const growthColor = (g: number) => { const d = g - props.nation.growth; return d < 0 ? mix(EVEN, FALL, -d / 0.15) : mix(EVEN, RISE, d / 0.25) }
/** Interest from half the country's to one and three quarters of it. */
const fanColor = (p: number) => mix(COLD, KEEN, (p / Math.max(0.001, props.nation.football) - 0.7) / 0.7)

/** Bubbles share out about the same ink in any year. */
const biggest = computed(() => Math.max(1, props.dots.reduce((t, d) => t + (props.layer === 'football' ? d.fans : d.people), 0) * 0.02))

const STYLE: Record<MapMarker['kind'], { r: number; fill: string; ring: string }> = {
  home: { r: 7, fill: '#ffcd4a', ring: '#1a1408' },
  picked: { r: 7, fill: '#ffffff', ring: '#1b6fd6' },
  suggest: { r: 6, fill: '#4bd3f2', ring: '#06222b' },
  club: { r: 4.5, fill: '#c3c7c2', ring: '#20241f' },
  town: { r: 2.5, fill: '#e8ece6', ring: '#20241f' },
}

function draw() {
  const el = canvas.value
  const c = el?.getContext('2d')
  if (!el || !c) return
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const [w, h] = [width.value, height.value]
  if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr) }
  const k = scale.value
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, h)
  c.save()
  c.translate(w / 2 - view.value.x * k, h / 2 - view.value.y * k)
  c.scale(k, k)
  c.lineJoin = 'round'
  c.strokeStyle = 'rgba(235, 240, 230, 0.22)'
  c.lineWidth = 0.8 / k
  c.stroke(borders)
  c.strokeStyle = 'rgba(235, 240, 230, 0.6)'
  c.lineWidth = 1.2 / k
  c.stroke(land)
  c.restore()

  if (props.layer) {
    for (const d of props.dots) {
      const n = props.layer === 'football' ? d.fans : d.people
      const r = Math.max(0.5, 26 * Math.sqrt(n / biggest.value) * k)
      const [x, y] = [toX(d.x), toY(d.y)]
      if (x < -r || y < -r || x > w + r || y > h + r) continue
      const rgb = props.layer === 'football' ? fanColor(d.fanPct) : growthColor(d.growth)
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fillStyle = `rgba(${rgb}, 0.5)`
      c.fill()
      if (r > 2.5) { c.strokeStyle = `rgba(${rgb}, 0.9)`; c.lineWidth = 0.8; c.stroke() }
    }
  }

  // Cities: least important first, so the club's own is never covered; names where there is room.
  const list = shown.value
  for (const m of [...list].reverse()) {
    const st = STYLE[m.kind]
    c.beginPath()
    c.arc(toX(m.x), toY(m.y), st.r, 0, Math.PI * 2)
    c.fillStyle = st.fill
    c.fill()
    c.lineWidth = 2
    c.strokeStyle = st.ring
    c.stroke()
  }
  c.font = 'bold 11px Verdana, sans-serif'
  c.textBaseline = 'middle'
  const used: [number, number, number, number][] = list.filter((m) => m.kind !== 'town').map((m) => { const r = STYLE[m.kind].r + 1; return [toX(m.x) - r, toY(m.y) - r, toX(m.x) + r, toY(m.y) + r] })
  for (const m of list) {
    if (m.kind === 'club' && view.value.zoom < 1.8) continue
    if (m.kind === 'town' && view.value.zoom < 4) continue
    const [x, y, tw] = [toX(m.x), toY(m.y), c.measureText(m.label).width]
    if (x < 0 || y < 0 || x > w || y > h) continue
    const r = STYLE[m.kind].r + 4
    const spots: [number, number][] = [[x + r, y], [x - r - tw, y], [x - tw / 2, y - r - 5], [x - tw / 2, y + r + 5]]
    const free = spots.find(([sx, sy]) => sx >= 2 && sx + tw <= w - 2 && sy >= 7 && sy <= h - 7 && used.every(([a, b, cc, d]) => sx > cc || sx + tw < a || sy - 7 > d || sy + 7 < b))
      ?? (m.kind === 'home' || m.kind === 'picked' ? [Math.min(w - tw - 2, Math.max(2, x + r)), y] as [number, number] : null)
    if (!free) continue
    used.push([free[0], free[1] - 7, free[0] + tw, free[1] + 7])
    c.lineWidth = 3
    c.strokeStyle = 'rgba(2, 13, 4, 0.9)'
    c.strokeText(m.label, free[0], free[1])
    c.fillStyle = m.kind === 'home' ? '#ffcd4a' : m.kind === 'suggest' ? '#8fe6fb' : m.kind === 'picked' ? '#ffffff' : 'rgba(235, 240, 230, 0.85)'
    c.fillText(m.label, free[0], free[1])
  }
}
const shown = computed(() => props.markers.filter((m) => m.kind !== 'town' || view.value.zoom >= TOWNS_FROM))

let frame = 0
const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
watch([() => props.dots, shown, () => props.layer, view, width, height], redraw)
let sizer: ResizeObserver | null = null
onMounted(() => {
  const box = canvas.value!.parentElement!
  sizer = new ResizeObserver(measure)
  sizer.observe(box)
  window.addEventListener('resize', measure)
  measure()
})
const sideways = window.matchMedia('(orientation: landscape) and (max-height: 560px)')
function measure() {
  const box = canvas.value?.parentElement
  if (!box) return
  width.value = Math.max(200, box.clientWidth)
  // Clear of the banner, the key and the ticker.
  room.value = sideways.matches ? Math.max(180, window.innerHeight - 142) : Infinity
  look(view.value.zoom, view.value.x, view.value.y)
  redraw()
}
onBeforeUnmount(() => { sizer?.disconnect(); window.removeEventListener('resize', measure); cancelAnimationFrame(frame) })

// ---- Fingers and mice ----

const down = new Map<number, { x: number; y: number }>()
let moved = 0
let lastTap = 0
const at = (e: PointerEvent | WheelEvent | MouseEvent) => { const b = canvas.value!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
function onDown(e: PointerEvent) {
  if (!down.size) moved = 0
  down.set(e.pointerId, at(e))
  try { canvas.value!.setPointerCapture(e.pointerId) } catch { /* the pointer is already gone */ }
}
function onMove(e: PointerEvent) {
  const was = down.get(e.pointerId)
  if (!was) return
  const now = at(e)
  const others = [...down].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
  down.set(e.pointerId, now)
  moved += Math.hypot(now.x - was.x, now.y - was.y)
  if (others.length === 1) {
    const o = others[0]!
    const before = Math.hypot(was.x - o.x, was.y - o.y)
    const after = Math.hypot(now.x - o.x, now.y - o.y)
    if (before > 0) zoomAt(after / before, (now.x + o.x) / 2, (now.y + o.y) / 2)
    moved = 99
  } else if (!others.length) {
    look(view.value.zoom, view.value.x - (now.x - was.x) / scale.value, view.value.y - (now.y - was.y) / scale.value)
  }
}
function onUp(e: PointerEvent) {
  const p = down.get(e.pointerId)
  down.delete(e.pointerId)
  if (!p || e.type === 'pointercancel' || down.size || moved > 8) return
  const hit = shown.value.map((m) => ({ m, d: Math.hypot(toX(m.x) - p.x, toY(m.y) - p.y) })).filter((x) => x.d < 24).sort((a, b) => a.d - b.d)[0]
  if (hit) return emit('pick', hit.m.id)
  if (e.timeStamp - lastTap < 350) { zoomAt(2, p.x, p.y); lastTap = 0 } else lastTap = e.timeStamp
}
function onWheel(e: WheelEvent) {
  const p = at(e)
  zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y)
}
</script>

<template>
  <div class="us-map" data-no-swipe>
    <canvas
      ref="canvas"
      :style="{ width: `${width}px`, height: `${height}px`, touchAction: view.zoom > 1 ? 'none' : 'pan-y' }"
      role="img"
      aria-label="Map of the United States with the league's cities"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @wheel.prevent="onWheel"
    />
    <div class="zoom">
      <button aria-label="Zoom in" @click="zoomAt(1.8)">+</button>
      <button aria-label="Zoom out" :disabled="view.zoom <= 1" @click="zoomAt(1 / 1.8)">−</button>
      <button v-if="view.zoom > 1" class="all" @click="look(1, 0, 0)">All</button>
    </div>
  </div>
</template>

<style scoped>
.us-map { position: relative; width: 100%; background: rgba(2, 13, 4, 0.55); overflow: hidden; }
canvas { display: block; cursor: grab; }
canvas:active { cursor: grabbing; }
.zoom { position: absolute; left: 4px; bottom: 4px; display: flex; gap: 4px; }
.zoom button { min-width: 32px; height: 32px; padding: 0 6px; border: 1px solid var(--panel-light); background: rgba(2, 13, 4, 0.8); color: var(--ink); font: bold 16px Verdana, sans-serif; cursor: pointer; }
.zoom button:disabled { opacity: 0.4; }
.zoom .all { font-size: 11px; }
</style>
