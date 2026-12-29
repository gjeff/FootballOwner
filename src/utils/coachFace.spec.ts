import { svgsIndex } from 'facesjs'
import { describe, expect, it } from 'vitest'
import { coachFace, playerFace } from './playerFace'

describe('coachFace', () => {
  it('is the same every time, and only draws parts faces.js has', async () => {
    for (let i = 0; i < 40; i++) {
      for (const age of [32, 50, 70]) {
        const f = await coachFace(`c${i}`, age)
        expect(await coachFace(`c${i}`, age)).toEqual(f)
        for (const part of ['hair', 'facialHair', 'eyeLine', 'smileLine', 'miscLine', 'glasses'] as const)
          expect(svgsIndex[part] as readonly string[]).toContain(f[part].id)
      }
    }
  })
  it('keeps his face and grays his hair as he ages', async () => {
    const [player, young, old] = [await playerFace('c1'), await coachFace('c1', 33), await coachFace('c1', 70)]
    expect(old.eye).toEqual(player.eye)
    expect(old.body.color).toBe(player.body.color)
    expect(young.hair.color).toBe(player.hair.color)
    expect(old.hair.color).not.toBe(player.hair.color)
  })
})
