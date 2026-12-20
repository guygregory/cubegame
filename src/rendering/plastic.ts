import type { Vector3 } from 'three'
import type { Face } from '../game/model.ts'
import { seeded, surface } from './canvas.ts'

type Context = CanvasRenderingContext2D
type Point = { x: number; y: number }
const pigments: Record<Face, [number, number, number]> = {
  U: [240, 244, 249], R: [255, 32, 36], F: [4, 218, 72],
  D: [255, 238, 41], L: [255, 120, 21], B: [15, 100, 253],
}

// Each corner belongs to one of three moulds. Only the two inner corners
// of an edge curve around the round center cap. Corner pieces are squarer.
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
const radii = Array.from({ length: 9 }, (_, i) => {
  const col = i % 3 - 1, row = Math.floor(i / 3) - 1
  return corners.map(([u, v]) => {
    if (i === 4) return 0.49
    if (row * col === 0 && col * u + row * v < 0) return 0.375
    return 0.075
  })
})

function rounded(points: Point[], size: number | number[]) {
  const path = new Path2D()
  for (let i = 0; i < 4; i++) {
    const p = points[i], a = points[(i + 3) % 4], b = points[(i + 1) % 4]
    const r = typeof size === 'number' ? size : size[i]
    const x = p.x + (a.x - p.x) * r, y = p.y + (a.y - p.y) * r
    if (i === 0) path.moveTo(x, y)
    else path.lineTo(x, y)
    path.quadraticCurveTo(p.x, p.y, p.x + (b.x - p.x) * r, p.y + (b.y - p.y) * r)
  }
  path.closePath()
  return path
}

// A single fine grain pass over the opaque plastic, independent of the
// number of visible pieces and without per-frame pixel reads.
let grain: CanvasPattern | null = null
export function frost(ctx: Context) {
  if (!grain) {
    const noise = surface(96)
    const pixels = noise.createImageData(96, 96)
    const rand = seeded(407)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = rand() * 2 - 1
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value > 0 ? 255 : 0
      pixels.data[i + 3] = Math.abs(value) * 6
    }
    noise.putImageData(pixels, 0, 0)
    grain = noise.createPattern(noise.canvas, 'repeat')
  }
  if (!grain) return
  ctx.save()
  ctx.resetTransform()
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = grain
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

export const cameraZ = 10
const focal = 1 / Math.tan(31 * Math.PI / 360)

// Project in camera space, one unit per cubie. Surface lighting follows
// the normal as the player tilts the cube under a wide studio light.
export function drawCap(ctx: Context, p: Vector3, normal: Vector3, u: Vector3, v: Vector3, index: number, face?: Face) {
  const project = (x: number, y: number, lift = 0) => {
    const k = focal / (cameraZ - p.z - normal.z * lift - u.z * x - v.z * y)
    return { x: (p.x + normal.x * lift + u.x * x + v.x * y) * k, y: (p.y + normal.y * lift + u.y * x + v.y * y) * k }
  }
  const quad = (r: number, lift = 0) => corners.map(([x, y]) => project(x * r, y * r, lift))
  const size = focal / (cameraZ - p.z)
  const cy = p.y * size, cx = p.x * size
  const span = size * Math.max(.13, Math.abs(u.y) + Math.abs(v.y))
  const gradient = () => ctx.createLinearGradient(cx - size * 0.16, cy + span * 0.49, cx + size * 0.16, cy - span * 0.49)
  const radius = face ? radii[index] : 0.11
  const exposure = .823 + .098 * normal.y - .063 * normal.x + .154 * normal.z + .063 * cy
  const [r, g, b] = face ? pigments[face] : [186, 191, 218]
  const tint = (intensity: number, haze: number) => {
    const k = intensity * exposure * (1 - haze)
    return `rgb(${Math.round(r * k + 243 * haze)},${Math.round(g * k + 249 * haze)},${Math.round(b * k + 255 * haze + 3)})`
  }

  // Recessed mechanism, moulded side wall, and a tiny radiused lip.
  ctx.fillStyle = face ? tint(.13, .325) : '#a5abc2'
  ctx.fill(rounded(quad(.512, -.027), .04))
  if (face) {
    ctx.fillStyle = tint(.73, .065)
    ctx.fill(rounded(quad(.498, -.025), radius))
  }
  const bevel = gradient()
  bevel.addColorStop(0, tint(1.12, .66))
  bevel.addColorStop(.2, tint(1.05, .21))
  bevel.addColorStop(.65, tint(.935, .10))
  bevel.addColorStop(1, tint(.802, .025))
  ctx.fillStyle = bevel
  ctx.fill(rounded(quad(.488), radius))

  const paint = gradient()
  paint.addColorStop(0, tint(1.045, .14))
  paint.addColorStop(.54, tint(1, .036))
  paint.addColorStop(1, tint(.92, .021))
  ctx.fillStyle = paint
  ctx.fill(rounded(quad(.459, .005), radius))

  // Shallow round recesses on the white center and magnet sockets on a
  // turning layer's exposed internal surface. The white cap stays blank.
  if ((index === 4 && face === 'U') || !face) {
    const dimple = (x: number, y: number, radius: number) => {
      const center = project(x, y)
      const edgeX = project(x + radius, y), edgeY = project(x, y + radius)
      ctx.save()
      ctx.transform(edgeX.x - center.x, edgeX.y - center.y, edgeY.x - center.x, edgeY.y - center.y, center.x, center.y)
      const shade = ctx.createLinearGradient(-.4, -1, .4, 1)
      shade.addColorStop(0, face ? '#63687f74' : '#3c4168af')
      shade.addColorStop(.65, face ? '#e3e7ef50' : '#cdcde1a6')
      shade.addColorStop(1, '#ffffffdc')
      ctx.fillStyle = shade
      ctx.beginPath()
      ctx.arc(0, 0, 1, 0, Math.PI * 2)
      ctx.fill()
      if (!face) {
        // Clear round magnet housing, with a recessed spindle.
        ctx.strokeStyle = '#4243669c'
        ctx.lineWidth = .085
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(0, 0, .73, 0, Math.PI * 2)
        ctx.fillStyle = '#606381a6'
        ctx.fill()
        ctx.strokeStyle = '#dce4ffcf'
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(0, 0, .37, 0, Math.PI * 2)
        ctx.fillStyle = shade
        ctx.fill()
      }
      ctx.restore()
    }
    if (face) for (const [x, y] of corners) dimple(.301 * x, .301 * y, .072)
    else {
      const x = index % 3 - 1, y = Math.floor(index / 3) - 1
      if (x && y) dimple(x * .21, y * .21, .167)
    }
  }
}
