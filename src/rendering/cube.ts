import { Euler, Quaternion, Vector3 } from 'three'
import { faces, solved, type Face, type Move } from '../game/model.ts'
import { fit } from './canvas.ts'
import { cameraZ, drawCap, frost } from './plastic.ts'

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const neg = (v: Vector3) => v.clone().negate()

// Grip check looks straight down the front columns from slightly above.
// The connected title screen retains its three-face view.
const gripPose = new Euler(.43, 0, 0)
const titlePose = new Euler(.38, -.53, 0, 'ZXY')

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

// The moving slice and the remainder of the cube are convex blocks
// sharing a cut plane. Draw the block beyond the cut first, then cover
// its exposed mechanism with the nearer block. No face-center sorting.
function drawBlock(ctx: CanvasRenderingContext2D, state: string, q: Quaternion, cut?: Face, moving = false) {
  const axis = cut && axes[cut][0]
  const center = new Vector3()
  for (const face of faces) {
    const [n, u, v] = axes[face]
    const normal = n.clone().applyQuaternion(q)
    const inside = axis && axis.dot(n) === (moving ? -1 : 1)
    const distance = inside ? (moving ? -.5 : .5) : 1.5
    if (normal.z * cameraZ <= distance) continue
    const x = u.clone().applyQuaternion(q), y = v.clone().applyQuaternion(q)
    const base = faces.indexOf(face) * 9
    for (let i = 0; i < 9; i++) {
      const slot = slots[base + i]
      if (!inside && axis && (axis.dot(slot.center) === 1) !== moving) continue
      center.copy(normal).multiplyScalar(distance).addScaledVector(x, i % 3 - 1).addScaledVector(y, Math.floor(i / 3) - 1)
      drawCap(ctx, center, normal, x, y, i, inside ? undefined : state[base + i] as Face)
    }
  }
}

export class CubeView {
  private reported = solved
  private correction?: (state: string) => string
  private facelets = solved
  private turning?: { move: Move; before: string; start: number }
  private sensor?: Quaternion
  private basis?: Quaternion
  private gyro = new Quaternion()
  private orientation = new Quaternion()
  private last?: { canvas: HTMLCanvasElement; w: number; h: number; ratio: number; state: string; pose: Quaternion; twist: number }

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

  draw(canvas: HTMLCanvasElement, mode: 'demo' | 'live' | 'grip', time: number, reduced: boolean) {
    const t = reduced ? 0 : time / 1000
    const pose = mode === 'demo'
      ? new Euler(0.53 + Math.sin(t * 0.65) * 0.06, -0.73 + Math.sin(t * 0.55) * 0.23, 0.14 + Math.sin(t) * 0.045, 'ZXY')
      : mode === 'grip' ? gripPose : titlePose
    const rotation = new Quaternion().setFromEuler(pose)
    if (mode !== 'demo') rotation.multiply(this.orientation.slerp(this.gyro, 0.25))

    let state = this.facelets
    let cut: Face | undefined
    let twist = 0
    if (mode === 'demo') {
      // Turn the top layer on the idle model only.
      state = solved
      cut = 'U'
      const phase = Math.sin(t * 1.12)
      // Slow down as the magnets bring the faces back into alignment.
      twist = -.38 * (1 - phase * (1.5 - .5 * phase * phase))
    } else if (this.turning) {
      const { start, move, before } = this.turning
      const progress = Math.max(0, (time - start) / 165)
      if (progress >= 1 || reduced) this.turning = undefined
      else {
        state = before
        cut = move[0] as Face
        twist = angle(move) * (1 - (1 - progress) ** 3)
      }
    }

    // A stationary live cube (or a reduced-motion demo) can retain its frame.
    // Compare against the last painted pose so small gyro changes accumulate.
    const last = this.last
    const ratio = window.devicePixelRatio
    if (last && last.canvas === canvas && last.state === state && last.twist === twist &&
        Math.abs(last.pose.dot(rotation)) > .99999999 && last.ratio === ratio &&
        last.w === canvas.clientWidth && last.h === canvas.clientHeight) return
    const { ctx, w, h } = fit(canvas)
    if (!w || !h) return
    this.last = { canvas, w, h, state, pose: rotation, twist, ratio }
    ctx.translate(w / 2, mode === 'demo' ? h * .474 : h / 2)
    const scale = Math.min(w, h) * 0.50
    ctx.scale(scale, -scale)
    if (cut) {
      const axis = axes[cut][0]
      const rotating = rotation.clone().multiply(new Quaternion().setFromAxisAngle(axis, twist))
      const inFront = axis.clone().applyQuaternion(rotation).z * cameraZ > 0.5
      drawBlock(ctx, state, inFront ? rotation : rotating, cut, !inFront)
      drawBlock(ctx, state, inFront ? rotating : rotation, cut, inFront)
    } else drawBlock(ctx, state, rotation)
    frost(ctx)
  }
}
