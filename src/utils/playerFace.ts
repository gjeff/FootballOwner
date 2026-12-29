import type { FaceConfig } from 'facesjs'
import type { PlayerLook } from '@/types/people'

// A player's drawn face (faces.js). Nothing is saved but the owner's changes, as small numbers: the
// face comes from a seed taken from the player's id, so the same player always looks the same
// (faces.js is pinned in package.json; a new version could change every face). Every skin tone is
// equally likely.

const RACES = ['white', 'black', 'brown', 'asian'] as const
type Race = (typeof RACES)[number]

/** Every skin tone faces.js draws, light to dark, and the hair colors that go with it. */
export const SKIN_TONES: readonly { color: string; race: Race }[] = [
  { color: '#fedac7', race: 'asian' }, { color: '#f2d6cb', race: 'white' }, { color: '#f0c5a3', race: 'asian' }, { color: '#ddb7a0', race: 'white' },
  { color: '#eab687', race: 'asian' }, { color: '#bb876f', race: 'brown' }, { color: '#aa816f', race: 'brown' }, { color: '#a67358', race: 'brown' },
  { color: '#ad6453', race: 'black' }, { color: '#74453d', race: 'black' }, { color: '#5c3937', race: 'black' },
]

/** Stable 32-bit hash of a string. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** mulberry32: a small seeded generator standing in for Math.random while faces.js draws. */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The face as drawn: his own, with whichever parts the owner has changed. */
export async function playerFace(playerId: string, look: PlayerLook = {}): Promise<FaceConfig> {
  const { generate } = await import('facesjs')
  const draw = (seed: string, race?: Race): FaceConfig => {
    const random = seeded(hash(seed))
    const original = Math.random
    Math.random = random
    try {
      return generate(
        { jersey: { id: 'football' }, accessories: { id: 'none' }, glasses: { id: 'none' } },
        { gender: 'male', race: race ?? RACES[Math.floor(random() * RACES.length)] },
      )
    } finally {
      Math.random = original
    }
  }
  const base = look.face ? `${playerId}#${look.face}` : playerId
  let face = draw(base)
  if (look.features) {
    const { fatness, head, ear, eye, eyebrow, eyeLine, nose, mouth, smileLine, miscLine, facialHair } = draw(`${base}#features${look.features}`)
    face = { ...face, fatness, head: { ...head, shave: face.head.shave }, ear, eye, eyebrow, eyeLine, nose, mouth, smileLine, miscLine, facialHair }
  }
  const tone = SKIN_TONES.find((t) => t.color === look.skin)
  if (tone) face = { ...face, body: { ...face.body, color: tone.color } }
  if (look.hair) {
    // A color that goes with his skin.
    const race = SKIN_TONES.find((t) => t.color === face.body.color)?.race
    const { hair, hairBg, head } = draw(`${base}#hair${look.hair}`, race)
    face = { ...face, hair, hairBg, head: { ...face.head, shave: head.shave } }
  }
  return face
}

// ---- Coaches (Jeff, Dec 29) ----

/** Hair a man of coaching age wears, fuller first, and the thinner kinds that come with the years. */
const COACH_HAIR = ['short', 'short2', 'short3', 'parted', 'crop', 'short-fade', 'middle-part', 'spike2']
const THIN_HAIR = ['short-bald', 'short-bald', 'bald']
const COACH_BEARDS = ['none', 'none', 'none', 'none', 'mustache1', 'mustache-thin', 'goatee4', 'fullgoatee', 'beard2', 'sideburns1']
const FOREHEADS = ['forehead2', 'forehead3', 'forehead4', 'forehead5']
const BAGS = ['line3', 'line4', 'line5']

const mix = (hex: string, to: string, share: number) => {
  const c = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `#${[0, 1, 2].map((i) => Math.round(c(hex, i) + (c(to, i) - c(hex, i)) * share).toString(16).padStart(2, '0')).join('')}`
}

/**
 * A coach's face: his own from his id, like a player's, then aged. When he starts to go gray, and
 * whether he loses his hair or wears glasses, are his own; how far along he is depends on his age,
 * so he grows older as the years pass.
 */
export async function coachFace(personId: string, age: number): Promise<FaceConfig> {
  const face = await playerFace(personId)
  const random = seeded(hash(`${personId}#coach`))
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!
  // Every draw is made whatever his age, so a birthday changes only what it should.
  const [full, thin, beard, forehead, bags, smile] = [pick(COACH_HAIR), pick(THIN_HAIR), pick(COACH_BEARDS), pick(FOREHEADS), pick(BAGS), pick(['line1', 'line2', 'line3', 'line4'])]
  const grayFrom = 34 + random() * 14
  const thinFrom = random() < 0.45 ? 38 + random() * 22 : Infinity
  const glassesFrom = random() < 0.5 ? 36 + random() * 20 : Infinity
  const gray = Math.min(1, Math.max(0, (age - grayFrom) / 22))
  return {
    ...face,
    fatness: Math.min(1, face.fatness * 0.6 + 0.3 + Math.max(0, age - 35) * 0.006),
    hair: { ...face.hair, id: age >= thinFrom ? thin : full, color: mix(face.hair.color, '#dcdcdc', gray * 0.9) },
    hairBg: { ...face.hairBg, id: 'none' },
    head: { ...face.head, shave: 'rgba(0,0,0,0)' },
    facialHair: { ...face.facialHair, id: beard },
    eyeLine: { ...face.eyeLine, id: age >= 40 ? bags : 'none' },
    smileLine: { ...face.smileLine, id: smile, size: Math.min(1.6, 0.8 + Math.max(0, age - 35) * 0.03) },
    miscLine: { ...face.miscLine, id: age >= 38 ? forehead : 'none' },
    glasses: { ...face.glasses, id: age >= glassesFrom ? 'glasses2-black' : 'none' },
    accessories: { ...face.accessories, id: 'none' },
    jersey: { ...face.jersey, id: 'coach-jacket' },
  }
}

/** A dark jacket, a white shirt and a tie in the team's color, on the same shoulders as the jerseys. */
export const COACH_JACKET =
  '<g stroke="#000" stroke-linejoin="round">' +
  '<path fill="#f4f4f4" stroke-width="4" d="M122 500 L200 560 L278 500 L300 610 L100 610 Z"/>' +
  '<path fill="$[primary]" stroke-width="3" d="M188 556 L212 556 L217 574 L208 582 L216 610 L184 610 L192 582 L183 574 Z"/>' +
  '<path fill="#ffffff" stroke-width="4" d="M120 494 L200 556 L168 586 L112 512 Z M280 494 L200 556 L232 586 L288 512 Z"/>' +
  '<path fill="#39414f" stroke-width="6" d="M116 498 C90 494 35 500 20 510 C10 520 9 531 5 550 C0 580 0 585 0 612 L168 612 Z M284 498 C310 494 365 500 380 510 C390 520 391 531 395 550 C400 580 400 585 400 612 L232 612 Z"/>' +
  '<path fill="#4a5466" stroke-width="4" d="M116 498 L104 540 L122 548 L112 562 L168 612 Z M284 498 L296 540 L278 548 L288 562 L232 612 Z"/>' +
  '</g>'
