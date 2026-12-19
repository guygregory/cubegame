import { PerspectiveCamera, Vector3 } from 'three'
import { beatTime, colors, type Face, type Move, type SongChart } from '../game/model.ts'
import type { Feedback, Round } from '../game/round.ts'
import { fit, glow, surface } from './canvas.ts'

const tau = Math.PI * 2

// Ease the distant portion of the approach so even adjacent beats are legible.
// The camera projects a point at depth 1 onto the receptor at 82% screen height.
export function depthAt(remaining: number, approach: number) {
  const progress = 1 - remaining / approach
  return 0.1 + 0.9 * progress / (1.58 - 0.58 * progress)
}

export function tileScale(depth: number) {
  return 0.31 + depth * 0.69
}

function tileTexture(move: Move) {
  const ctx = surface(440, 300)
  const color = colors[move[0] as Face]
  const ink = '#0a1025'
  ctx.lineJoin = 'round'
  // Slightly tapered top edge follows the plane of the highway.
  function plate(y: number, fill: string | CanvasGradient, stroke: string, width: number) {
    ctx.save()
    ctx.translate(0, y)
    ctx.beginPath()
    ctx.moveTo(72, 24)
    ctx.lineTo(368, 24)
    ctx.quadraticCurveTo(394, 24, 398, 48)
    ctx.lineTo(420, 218)
    ctx.quadraticCurveTo(424, 249, 395, 249)
    ctx.lineTo(45, 249)
    ctx.quadraticCurveTo(16, 249, 20, 218)
    ctx.lineTo(42, 48)
    ctx.quadraticCurveTo(46, 24, 72, 24)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke()
    ctx.restore()
  }
  plate(18, ink, color, 5)
  plate(12, color + '88', ink, 7)
  plate(0, color, '#ffffffc9', 5)
  const gloss = ctx.createLinearGradient(0, 22, 0, 252)
  gloss.addColorStop(0, '#ffffff99')
  gloss.addColorStop(0.5, '#ffffff11')
  gloss.addColorStop(0.51, '#ffffff00')
  gloss.addColorStop(1, '#06012533')
  plate(0, gloss, '#ffffff55', 10)
  ctx.fillStyle = ink
  ctx.font = '900 184px Saira, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(move[0], move.length === 1 ? 151 : 130, 202)
  if (move.length === 2) {
    ctx.beginPath()
    ctx.moveTo(216, 52)
    ctx.lineTo(249, 52)
    ctx.lineTo(222, 111)
    ctx.lineTo(199, 111)
    ctx.fill()
  }
  ctx.translate(move.length === 1 ? 306 : 321, 143)
  ctx.scale(move.length === 1 ? 1 : -1, 1)
  ctx.lineWidth = 17
  ctx.lineCap = 'round'
  ctx.strokeStyle = ink
  ctx.beginPath()
  ctx.arc(0, 0, 43, 0.62, 5.9)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(12, -28)
  ctx.lineTo(45, -6)
  ctx.lineTo(64, -43)
  ctx.stroke()
  return ctx.canvas
}

interface Particle {
  x: number
  y: number
  born: number
  color: string
}

export class Highway {
  private canvas: HTMLCanvasElement
  private camera = new PerspectiveCamera(90, 1, 0.1, 50)
  private point = new Vector3()
  private tiles = new Map<Move, HTMLCanvasElement>()
  private particles: Particle[] = Array.from({ length: 64 }, () => ({ born: -Infinity, x: 0, y: 0, color: '' }))
  private nextParticle = 0
  private flashAt = -Infinity
  private flashColor = ''
  private missed?: { move: Move; time: number }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
  }

  reset() {
    this.flashAt = -Infinity
    this.missed = undefined
    for (const particle of this.particles) particle.born = -Infinity
  }

  feedback(event: Feedback, time: number, reduced: boolean, inputOffset = 0) {
    const bad = event.judgement === 'miss' || event.judgement === 'wrong'
    const color = bad ? '#ff2864' : colors[event.move[0] as Face]
    this.flashAt = time
    this.flashColor = color
    if (event.judgement === 'miss') this.missed = { move: event.move, time: time - inputOffset - event.delta }
    if (bad || reduced) return
    for (let i = 0; i < 22; i++) {
      const p = this.particles[this.nextParticle++ % this.particles.length]
      const direction = Math.random() * tau
      const radius = Math.random() * 0.25 + 0.12
      p.born = time
      p.x = Math.cos(direction) * radius
      p.y = Math.sin(direction) * radius - 0.08
      p.color = i % 4 === 0 ? '#ffffff' : color
    }
  }

  draw(chart: SongChart, round: Round, time: number, reduced: boolean, conserve: boolean) {
    const { ctx, w, h } = fit(this.canvas, conserve ? 1 : 1.75)
    if (!h || !w) return
    if (this.camera.aspect !== w / h) {
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
    const halfWidth = Math.min(0.82 * w / h, 1.12)
    const cx = w / 2
    const yHit = h * 0.82
    const tileWidth = Math.min(h * 0.208, w * 0.42)
    const approach = round.windows.approach
    const beat = (time - chart.offsetMs) * chart.bpm / 60000
    const flash = Math.max(0, Math.min(1, 1 - (time - this.flashAt) / 260))
    const pulse = reduced ? 0 : (1 - (beat - Math.floor(beat))) ** 3
    const light = Math.min(1, 0.7 + pulse * 0.25 + Math.min(round.combo / 200, 0.25))

    // The runway is a strip in the XZ plane. Reuse the same camera and
    // projection for the rails, moving bar lines and the centers of the tiles.
    const project = (side: number, depth: number) => {
      const p = this.point.set(halfWidth * side, -1.42, -1 / depth).project(this.camera)
      return [cx + p.x * cx, h * (0.11 - p.y * 0.5)] as const
    }
    const lane = (side: number, depth: number) => ctx.lineTo(...project(side, depth))
    const start = 0.06
    const end = 1.27
    ctx.beginPath()
    ctx.moveTo(...project(-1, start))
    lane(1, start)
    lane(1, end)
    lane(-1, end)
    ctx.closePath()
    const track = ctx.createLinearGradient(0, h * 0.12, 0, h)
    track.addColorStop(0, '#24155900')
    track.addColorStop(0.14, '#171144f5')
    track.addColorStop(0.85, '#080729fb')
    track.addColorStop(1, '#100c35cc')
    ctx.fillStyle = track
    ctx.fill()

    const split = ctx.createLinearGradient(cx - w * 0.22, 0, cx + w * 0.22, 0)
    split.addColorStop(0, '#21e9ff')
    split.addColorStop(0.5, '#cc99ff')
    split.addColorStop(1, '#ff44cc')
    for (const side of [-1, 1]) {
      const rail = side < 0 ? '#23eaff' : '#ff38c9'
      ctx.strokeStyle = rail
      for (const offset of [0.5, 0.9, 1.075]) {
        ctx.globalAlpha = offset === 0.5 ? 0.14 : 0.45
        ctx.lineWidth = 1.25
        ctx.beginPath()
        ctx.moveTo(...project(side * offset, start))
        lane(side * offset, end)
        ctx.stroke()
      }
      ctx.globalAlpha = light
      ctx.beginPath()
      ctx.moveTo(...project(side, start))
      lane(side, end)
      ctx.lineWidth = 3
      ctx.shadowColor = rail
      ctx.shadowBlur = reduced || conserve ? 0 : 14
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    glow(ctx, cx, h * 0.155, h * 0.15, h * 0.026, '#a751ff99')
    glow(ctx, cx, h * 0.155, h * 0.065, h * 0.006, '#e4acff')
    ctx.strokeStyle = split
    for (let i = Math.floor(beat) - 1; i <= beat + approach * chart.bpm / 60000; i++) {
      const depth = depthAt(beatTime(chart, i) - time, approach)
      ctx.globalAlpha = (i % 4 === 0 ? 0.62 : 0.28) * Math.min(depth * 3, 1)
      ctx.lineWidth = i % 4 === 0 ? 2 : 1
      ctx.beginPath()
      ctx.moveTo(...project(-1, depth))
      lane(1, depth)
      ctx.stroke()
      ctx.lineWidth = Math.max(1, depth * 5)
      ctx.beginPath()
      for (const side of [-1, 1]) {
        ctx.moveTo(...project(side * 0.92, depth))
        lane(side * 1.055, depth)
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    const width = cx - project(-1, 1)[0]
    glow(ctx, cx, yHit, width * 1.1, tileWidth * 0.78, flash ? this.flashColor + '80' : '#8947ff77')
    ctx.fillStyle = split
    ctx.fillRect(cx - width, yHit - 2, width * 2, 4)
    ctx.fillStyle = '#fff'
    ctx.fillRect(cx - width, yHit - 0.75, width * 2, 1.5)
    ctx.save()
    ctx.translate(cx, yHit)
    const rx = tileWidth * 0.54, ry = tileWidth * 0.36
    ctx.beginPath()
    ctx.roundRect(-rx, -ry, rx * 2, ry * 2, 14)
    ctx.fillStyle = '#161234'
    ctx.fill()
    ctx.lineWidth = 3.5
    ctx.shadowBlur = 13
    ctx.shadowColor = flash ? this.flashColor : '#915aff'
    ctx.strokeStyle = flash ? this.flashColor : '#ffffff'
    ctx.stroke()
    ctx.shadowBlur = 0
    for (const sign of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(sign * (rx + 9), 0)
      ctx.lineTo(sign * (rx + 23), -10)
      ctx.lineTo(sign * (rx + 23), 10)
      ctx.fillStyle = '#fff'
      ctx.fill()
    }
    ctx.restore()

    const tile = (move: Move, remaining: number) => {
      const depth = depthAt(remaining, approach)
      const size = tileWidth * tileScale(depth)
      const [, y] = project(0, depth)
      if (!this.tiles.has(move)) this.tiles.set(move, tileTexture(move))
      ctx.globalAlpha = Math.max(0, Math.min(1, (approach - remaining) / 220, (h * 1.04 - y) / (h * 0.09)))
      ctx.drawImage(this.tiles.get(move)!, cx - size / 2, y - size * 150 / 440, size, size * 300 / 440)
    }
    for (let i = round.index; i < round.notes.length; i++) {
      const note = round.notes[i]
      if (note.time - time > approach) break
      tile(note.move, note.time - time)
    }
    if (this.missed && time - this.missed.time < 520) tile(this.missed.move, this.missed.time - time)
    ctx.globalAlpha = 1

    if (flash && !reduced) {
      ctx.globalAlpha = flash
      glow(ctx, cx, yHit, tileWidth * 1.4, tileWidth * 0.6, this.flashColor)
      ctx.globalAlpha = 1
    }
    for (const p of this.particles) {
      const age = (time - p.born) / 480
      if (age < 0 || age > 1) continue
      ctx.globalAlpha = 1 - age
      ctx.fillStyle = p.color
      const distance = (1 - (1 - age) ** 2) * Math.min(w, h)
      ctx.fillRect(cx + p.x * distance, yHit + p.y * distance + 54 * age * age, 5, 5)
    }
    ctx.globalAlpha = 1
  }
}
