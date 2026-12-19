import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { faces, solved, type Face, type Move } from '../game/model.ts'
import { fit } from './canvas.ts'

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const neg = (v: Vector3) => v.clone().negate()

// Normal, right and down in GAN's URFDLB facelet order, viewed face-on.
const axes = {
  U: [Y, X, Z], R: [X, neg(Z), neg(Y)], F: [Z, X, neg(Y)],
  D: [neg(Y), X, neg(Z)], L: [neg(X), Z, neg(Y)], B: [neg(Z), neg(X), neg(Y)],
}

export { solved }
const slots = faces.flatMap(face => {
  const [normal, u, v] = axes[face]
  return Array.from({ length: 9 }, (_, index) => ({
    normal, u, v,
    center: normal.clone().addScaledVector(u, index % 3 - 1).addScaledVector(v, Math.floor(index / 3) - 1),
  }))
})

const angle = (move: Move) => (move.length === 1 ? -1 : 1) * Math.PI / 2

// The other colors on a piece identify each sticker even after a turn.
// This lets a player align a physically solved cube for this connection
// without overwriting anything on the device.
const pieces = slots.map(({ center }) => slots.flatMap((slot, i) => slot.center.equals(center) ? [i] : []))
function stickerIds(state: string) {
  return pieces.map((piece, i) => state[i] + piece.map(j => state[j]).sort().join(''))
}

export function solvedReference(reported: string) {
  const colors = new Map(stickerIds(reported).map((id, i) => [id, solved[i]]))
  return (state: string) => stickerIds(state).map((id, i) => colors.get(id) ?? state[i]).join('')
}

export function turnFacelets(facelets: string, move: Move) {
  const result = facelets.split('')
  const axis = axes[move[0] as Face][0]
  const rotation = new Quaternion().setFromAxisAngle(axis, angle(move))
  slots.forEach(({ normal, center }, index) => {
    if (axis.dot(center) !== 1) return
    const p = center.clone().applyQuaternion(rotation).round()
    const n = normal.clone().applyQuaternion(rotation).round()
    const target = slots.findIndex(slot => slot.center.equals(p) && slot.normal.equals(n))
    result[target] = facelets[index]
  })
  return result.join('')
}

const lacquer: Record<Face, string[]> = {
  U: ['#ffffff', '#f6fcff', '#9ab5ed'],
  R: ['#ff7983', '#ff2049', '#d30536'],
  F: ['#8fffa4', '#0bef88', '#02a667'],
  D: ['#fffda2', '#ffdf26', '#f49508'],
  L: ['#ffd183', '#ff8820', '#f24605'],
  B: ['#62f5ff', '#029cff', '#1440dc'],
}

const display = ['R', 'U', "F'", 'L', 'D', 'R', 'B', "U'"] as const
const scramble = display.reduce<string>(turnFacelets, solved)
const camera = new PerspectiveCamera(31, 1, 0.1, 100)
camera.position.z = 10
camera.updateMatrixWorld()

function roundedQuad(vertices: Vector3[], radius: number) {
  const path = new Path2D()
  vertices.forEach((p, i) => {
    const a = vertices[(i + 3) % 4], b = vertices[(i + 1) % 4]
    const x = p.x + (a.x - p.x) * radius, y = p.y + (a.y - p.y) * radius
    if (i === 0) path.moveTo(x, y)
    else path.lineTo(x, y)
    path.quadraticCurveTo(p.x, p.y, p.x + (b.x - p.x) * radius, p.y + (b.y - p.y) * radius)
  })
  path.closePath()
  return path
}

// Project the actual 3D facelets with Three.js. Drawing the rounded, layered
// decals as vectors also works on devices without hardware WebGL.
export class CubeView {
  private reported = solved
  private correction?: (state: string) => string
  private facelets = solved
  private turning?: { move: Move; before: string; start: number }
  private sensor?: Quaternion
  private basis?: Quaternion
  private gyro = new Quaternion()
  private orientation = new Quaternion()

  reset(facelets: string) {
    this.reported = facelets
    this.facelets = this.correction?.(facelets) ?? facelets
    this.turning = undefined
  }

  align(physicallySolved: boolean) {
    this.correction = physicallySolved ? solvedReference(this.reported) : undefined
    this.reset(this.reported)
    this.center()
  }

  turn(move: Move, animate: boolean) {
    this.turning = animate ? { move, before: this.facelets, start: performance.now() } : undefined
    this.reported = turnFacelets(this.reported, move)
    this.facelets = this.correction?.(this.reported) ?? this.reported
  }

  center() {
    // The player's ready grip defines white up (+Y), green forward (+Z).
    // Rebase the sensor only. Even a scrambled cube keeps its actual stickers.
    this.basis = this.sensor?.clone().invert()
    this.gyro.identity()
    this.orientation.identity()
  }

  orient({ x, y, z, w }: { x: number; y: number; z: number; w: number }) {
    this.sensor ??= new Quaternion()
    this.sensor.set(x, z, -y, w).normalize()
    this.basis ??= this.sensor.clone().invert()
    this.gyro.copy(this.basis).multiply(this.sensor)
  }

  draw(canvas: HTMLCanvasElement, mode: 'demo' | 'live', time: number, reduced: boolean) {
    const { ctx, w, h } = fit(canvas)
    if (!w || !h) return
    const t = reduced ? 0 : time / 1000
    ctx.translate(w / 2, h / 2)
    const scale = Math.min(w, h) * 0.50
    ctx.scale(scale, -scale)
    const pose = mode === 'demo'
      ? new Euler(0.53 + Math.sin(t * 0.65) * 0.06, -0.73 + Math.sin(t * 0.55) * 0.23, 0.14 + Math.sin(t) * 0.045, 'ZXY')
      : new Euler(0.38, -0.53, 0, 'ZXY')
    const rotation = new Quaternion().setFromEuler(pose)
    if (mode === 'live') rotation.multiply(this.orientation.slerp(this.gyro, 0.25))

    let state = mode === 'demo' ? scramble : this.facelets
    let layer: Vector3 | undefined
    const rotating = rotation.clone()
    if (mode === 'live' && this.turning) {
      const { start, move, before } = this.turning
      const progress = Math.max(0, (time - start) / 165)
      if (progress >= 1 || reduced) this.turning = undefined
      else {
        state = before
        layer = axes[move[0] as Face][0]
        rotating.multiply(new Quaternion().setFromAxisAngle(layer, angle(move) * (1 - (1 - progress) ** 3)))
      }
    }

    const visible = slots.map(({ normal, u, v, center }, index) => {
      const q = layer?.dot(center) === 1 ? rotating : rotation
      const n = normal.clone().applyQuaternion(q)
      const p = center.clone().applyQuaternion(q).addScaledVector(n, 0.5)
      return { p, n, x: u.clone().applyQuaternion(q), y: v.clone().applyQuaternion(q), color: state[index] as Face }
    }).filter(({ n }) => n.z * camera.position.z > 1.5).sort((a, b) => a.p.z - b.p.z)

    ctx.lineJoin = 'round'
    for (const { p, n, x, y, color } of visible) {
      const quad = (size: number) => [[-1,-1], [1,-1], [1,1], [-1,1]].map(([u, v]) =>
        p.clone().addScaledVector(x, u * size).addScaledVector(y, v * size).project(camera))
      const body = roundedQuad(quad(0.5), 0.105)
      ctx.strokeStyle = '#03051a'
      ctx.lineWidth = 0.026
      ctx.stroke(body)
      ctx.fillStyle = '#08091c'
      ctx.fill(body)
      ctx.lineWidth = 0.006
      ctx.strokeStyle = n.x < -0.3 ? '#425c9f' : n.x > 0.3 ? '#573670' : '#7f75a5'
      ctx.stroke(body)
      const vertices = quad(0.442)
      const decal = roundedQuad(vertices, 0.14)
      const top = Math.max(...vertices.map(pt => pt.y))
      const bottom = Math.min(...vertices.map(pt => pt.y))
      const paint = ctx.createLinearGradient(0, top, 0.05, bottom)
      paint.addColorStop(0, lacquer[color][0])
      paint.addColorStop(0.46, lacquer[color][1])
      paint.addColorStop(1, lacquer[color][2])
      // Anchor the gradient to this cubie, independent of its horizontal position.
      const cx = vertices.reduce((sum, pt) => sum + pt.x, 0) / 4
      ctx.save()
      ctx.clip(decal)
      ctx.translate(cx, 0)
      ctx.fillStyle = paint
      ctx.fillRect(-1, bottom, 2, top - bottom)
      ctx.fillStyle = n.y > 0.5 ? '#ffffff23' : n.x > 0.3 ? '#1d005626' : '#003aff0a'
      ctx.fillRect(-1, bottom, 2, top - bottom)
      ctx.restore()
      const bevel = ctx.createLinearGradient(0, top, 0, bottom)
      bevel.addColorStop(0, '#ffffffef')
      bevel.addColorStop(0.25, '#ffffff77')
      bevel.addColorStop(0.7, '#400b6022')
      bevel.addColorStop(1, '#13022f99')
      ctx.strokeStyle = bevel
      ctx.lineWidth = 0.011
      ctx.stroke(decal)
    }
  }
}
