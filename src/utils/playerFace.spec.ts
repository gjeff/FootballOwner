import { describe, expect, it } from 'vitest'
import { playerFace, SKIN_TONES } from './playerFace'

describe('drawn faces', () => {
  it('draws the same player the same way, and changes only the part asked for', async () => {
    const own = await playerFace('p-1')
    expect(await playerFace('p-1')).toEqual(own)
    const { hair: _h, hairBg: _b, head: h1, ...rest } = await playerFace('p-1', { hair: 1 })
    const { hair: _h2, hairBg: _b2, head: h2, ...ownRest } = own
    expect(rest).toEqual(ownRest)
    expect(h1.id).toBe(h2.id)
    const features = await playerFace('p-1', { features: 1 })
    expect([features.hair, features.body]).toEqual([own.hair, own.body])
    expect(features.nose).not.toEqual(own.nose)
  })
  it('knows every skin tone it draws', async () => {
    const known = SKIN_TONES.map((t) => t.color)
    for (let i = 0; i < 60; i++) expect(known).toContain((await playerFace(`q-${i}`)).body.color)
    expect((await playerFace('p-1', { skin: known[10] })).body.color).toBe(known[10])
  })
})
