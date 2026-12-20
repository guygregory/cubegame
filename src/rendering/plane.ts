/**
 * Off-axis pinhole projection of one horizontal plane. Z is distance from
 * the camera in units of the distance to the strike line. X is measured in
 * pixels at that line. A constant belt speed means *Z*, not screen Y, is
 * linear in audio time. The cross-section at Z=1 is the target everywhere.
 */
const horizon = -0.08
export const strike = 0.78
export const farZ = (strike - horizon) / (.163 - horizon)
export const nearZ = (strike - horizon) / (1 - horizon)
export const travel = (approach: number) => approach * 0.80
export const distanceAt = (remaining: number, approach: number) => 1 + remaining / travel(approach)

export class Plane {
  readonly cx: number
  readonly sky: number
  readonly rise: number
  readonly rail: number
  readonly tile: number
  readonly halfLength: number
  readonly targetHalfWidth: number
  readonly targetHalfLength: number

  constructor(w: number, h: number) {
    this.cx = w / 2
    this.sky = horizon * h
    this.rise = (strike - horizon) * h
    this.rail = Math.min(w * .423, h * .545)
    this.tile = Math.min(w * .215, h * .115)
    this.halfLength = .080 * Math.min(1, Math.sqrt(2.1 * w / h))
    this.targetHalfWidth = this.tile * 1.115
    this.targetHalfLength = this.halfLength * 1.18
  }

  x(offset: number, z: number) { return this.cx + offset / z }
  y(z: number, elevation = 0) { return this.sky + (this.rise - elevation) / z }
  z(y: number) { return this.rise / (y - this.sky) }

  // The full key fits on the deck when its rear edge is at the far end.
  leadTime(approach: number) { return (farZ - 1 - this.halfLength) * travel(approach) }
  target(scale = 1) { return plate(this, 1, this.targetHalfWidth * scale, this.targetHalfLength * scale, .16) }
}

// Offsets are in plane coordinates, including the corner tangents. The
// target, keys and their rims share this footprint at different distances.
export function plate(p: Plane, z: number, width: number, length: number, bevel: number) {
  const path = new Path2D()
  const a = z + length, b = z - length, r = width * bevel
  const dz = length * bevel * 1.65
  path.moveTo(p.x(-width + r, a), p.y(a))
  path.lineTo(p.x(width - r, a), p.y(a))
  path.quadraticCurveTo(p.x(width, a), p.y(a), p.x(width, a - dz), p.y(a - dz))
  path.lineTo(p.x(width, b + dz), p.y(b + dz))
  path.quadraticCurveTo(p.x(width, b), p.y(b), p.x(width - r, b), p.y(b))
  path.lineTo(p.x(-width + r, b), p.y(b))
  path.quadraticCurveTo(p.x(-width, b), p.y(b), p.x(-width, b + dz), p.y(b + dz))
  path.lineTo(p.x(-width, a - dz), p.y(a - dz))
  path.quadraticCurveTo(p.x(-width, a), p.y(a), p.x(-width + r, a), p.y(a))
  path.closePath()
  return path
}
