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
