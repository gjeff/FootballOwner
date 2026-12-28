/** Size a player's photo is kept at: the shape of the drawn faces, small enough to live in the save (about 15 KB). */
const WIDTH = 200
const HEIGHT = 300

/** Read a chosen picture, crop it to the card's shape (keeping the top, where the face usually is) and shrink it. */
export async function playerPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.max(WIDTH / img.naturalWidth, HEIGHT / img.naturalHeight)
    const w = img.naturalWidth * scale
    const h = img.naturalHeight * scale
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No canvas')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.drawImage(img, (WIDTH - w) / 2, Math.min(0, (HEIGHT - h) * 0.25), w, h)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(url)
  }
}
