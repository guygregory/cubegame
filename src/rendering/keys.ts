import { colors, type Face, type Move } from '../game/model.ts'
import { glow, surface } from './canvas.ts'
import { cue } from './cues.ts'
import { plate, type Plane } from './plane.ts'

type Context = CanvasRenderingContext2D
const ink = '#090e24'

// Cache the typography, never the key's silhouette. The key changes taper
// continuously as its front and back edges approach the camera.
function label(move: Move, arrows: boolean) {
  const ctx = surface(360, 180)
  const prime = move.length > 1
  ctx.font = '900 194px Saira, sans-serif'
  ctx.fillStyle = ink
  const m = ctx.measureText(move[0])
  const width = m.actualBoundingBoxRight + m.actualBoundingBoxLeft
  const center = (arrows ? 101 : 180) - (prime ? 26 : 0)
  ctx.fillText(move[0], center + m.actualBoundingBoxLeft - width / 2, 90 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
  if (prime) {
    const x = center + width / 2 + 13
    ctx.beginPath()
    ctx.moveTo(x + 19, 13)
    ctx.lineTo(x + 53, 13)
    ctx.lineTo(x + 23, 69)
    ctx.lineTo(x, 69)
    ctx.fill()
  }
  if (arrows) {
    const { grid, arrow, matrix } = cue(move)
    ctx.translate(224, 38)
    ctx.scale(3.25, 3.25)
    ctx.transform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5])
    ctx.globalAlpha = .32
    ctx.fill(new Path2D(grid))
    ctx.globalAlpha = 1
    ctx.fill(new Path2D(arrow))
  }
  return ctx.canvas
}

export class Keys {
  private labels = new Map<string, HTMLCanvasElement>()

  draw(ctx: Context, p: Plane, z: number, move: Move, arrows: boolean) {
    const { tile, halfLength } = p
    const color = colors[move[0] as Face]
    const far = p.y(z + halfLength), near = p.y(z - halfLength)
    const height = near - far
    const width = tile * 2 / z
    if (z < 2) {
      const opacity = ctx.globalAlpha
      ctx.globalAlpha *= Math.min(1, 2 - z)
      glow(ctx, p.cx, p.y(z - halfLength * .5), width * .87, height, color + '54')
      ctx.globalAlpha = opacity
    }
    // The front lip and shadow stay inside the projected footprint.
    ctx.fillStyle = '#050820'
    ctx.fill(plate(p, z, tile, halfLength, .148))
    const cap = plate(p, z, tile * .969, halfLength * .943, .143)
    ctx.fillStyle = color
    ctx.fill(cap)
    const rim = ctx.createLinearGradient(0, far, 0, near)
    rim.addColorStop(0, '#ffffffb3')
    rim.addColorStop(.085, '#ffffff67')
    rim.addColorStop(.47, '#ffffff09')
    rim.addColorStop(.827, '#03043821')
    rim.addColorStop(.846, '#040426aa')
    rim.addColorStop(.96, '#04042666')
    rim.addColorStop(.99, '#04042609')
    ctx.fillStyle = rim
    ctx.fill(cap)
    ctx.strokeStyle = '#ffffffd9'
    ctx.lineWidth = Math.max(.65, height * .021)
    ctx.stroke(plate(p, z + .044 * halfLength, tile * .955, halfLength * .866, .14))
    const key = move + (arrows ? '+' : '')
    let texture = this.labels.get(key)
    if (!texture) {
      texture = label(move, arrows)
      this.labels.set(key, texture)
    }
    // Keep the type and icons facing the reader like a billboard. Anchor
    // them to the moving surface, but never squash them in the distance.
    const labelHeight = Math.min(width * .472, height * .856)
    ctx.imageSmoothingQuality = 'medium'
    ctx.drawImage(texture, p.cx - labelHeight, p.y(z + .035 * halfLength) - labelHeight / 2, labelHeight * 2, labelHeight)
  }
}
