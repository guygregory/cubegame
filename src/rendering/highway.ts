import { beatTime, colors, type Face, type Move, type SongChart } from '../game/model.ts'
import type { Feedback, Round } from '../game/round.ts'
import { fit, glow } from './canvas.ts'
import { Keys } from './keys.ts'
import { distanceAt, farZ, nearZ, Plane, travel } from './plane.ts'
import { cyan, pink, spectrum } from './road.ts'

type Context = CanvasRenderingContext2D
const clamp = (value: number) => Math.min(1, Math.max(0, value))

function bars(ctx: Context, p: Plane, chart: SongChart, time: number, approach: number, pulse: number) {
  const beatMs = 60000 / chart.bpm
  const beat = (time - chart.offsetMs) / beatMs
  const beatsPerZ = travel(approach) / beatMs
  const split = spectrum(ctx, p)
  // Include a line until its trailing edge has left the viewport. No
  // modulo scrolling, frame counters or clipping at an integer beat.
  const first = Math.ceil(beat + (nearZ - 1.03) * beatsPerZ)
  const last = Math.floor(beat + (farZ - 1) * beatsPerZ)
  // Clip the moving markings behind the fixed receptor. Each marking
  // has a constant extent in Z, including its luminous end caps.
  const mask = p.target(1.027)
  mask.rect(0, p.y(farZ), 2 * p.cx, p.y(nearZ) - p.y(farZ))
  ctx.save()
  ctx.clip(mask, 'evenodd')
  const stripe = (a: number, b: number, z: number, depth: number) => {
    ctx.beginPath()
    ctx.moveTo(p.x(a, z + depth), p.y(z + depth))
    ctx.lineTo(p.x(b, z + depth), p.y(z + depth))
    ctx.lineTo(p.x(b, z - depth), p.y(z - depth))
    ctx.lineTo(p.x(a, z - depth), p.y(z - depth))
    ctx.fill()
  }
  for (let i = last; i >= first; i--) {
    const z = distanceAt(beatTime(chart, i) - time, approach)
    const measure = i % 4 === 0
    const fade = clamp((farZ - z) / .95) * clamp(Math.abs(z - 1) / .032)
    ctx.fillStyle = split
    ctx.globalAlpha = fade * (measure ? .72 : .4)
    stripe(-p.rail * .92, p.rail * .92, z, measure ? .0019 : .0011)
    ctx.globalAlpha = fade
    for (const sign of [-1, 1]) {
      const side = sign * p.rail
      ctx.fillStyle = sign < 0 ? cyan : pink
      stripe(side * .83, side * .91, z, measure ? .011 : .0065)
      if (measure) {
        ctx.fillStyle = '#ffffffed'
        stripe(side * .836, side * .904, z, .002)
      }
    }
  }
  ctx.restore()
  if (pulse > .025) {
    ctx.globalAlpha = pulse * .7
    glow(ctx, p.cx, p.y(farZ), p.rail * .55, p.rise * .06, '#b5acff')
    ctx.globalAlpha = 1
  }
}

interface Particle {
  x: number
  y: number
  born: number
  color: string
}

export class Highway {
  private canvas: HTMLCanvasElement
  private keys = new Keys()
  private particles: Particle[] = Array.from({ length: 64 }, () => ({ born: -Infinity, x: 0, y: 0, color: '' }))
  private nextParticle = 0
  private flashAt = -Infinity
  private flashColor = ''
  private hit = false
  private missed: { move: Move; time: number }[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
  }

  reset() {
    this.flashAt = -Infinity
    this.missed.length = 0
    for (const particle of this.particles) particle.born = -Infinity
  }

  feedback(event: Feedback, time: number, reduced: boolean, inputOffset = 0) {
    const bad = event.judgement === 'miss' || event.judgement === 'wrong'
    const color = bad ? '#ff2864' : colors[event.move[0] as Face]
    this.flashAt = time
    this.flashColor = color
    this.hit = !bad
    if (event.judgement === 'miss') this.missed.push({ move: event.move, time: time - inputOffset - event.delta })
    if (bad || reduced) return
    for (let i = 0; i < 18; i++) {
      const p = this.particles[this.nextParticle++ % this.particles.length]
      p.born = time
      p.x = (i % 2 ? 1 : -1) * (1.1 + 2.45 * Math.random())
      p.y = Math.random() * 3.1 - 2.7
      p.color = i % 3 === 0 ? '#ffffff' : color
    }
  }

  draw(chart: SongChart, round: Round, time: number, reduced: boolean, conserve: boolean, arrows: boolean) {
    const { ctx, w, h } = fit(this.canvas, conserve ? 1 : 1.75)
    if (!h || !w) return
    const p = new Plane(w, h)
    const approach = round.windows.approach
    const beat = (time - chart.offsetMs) * chart.bpm / 60000
    const flash = clamp(1 - (time - this.flashAt) / 280)
    const pulse = reduced ? 0 : (1 - (beat - Math.floor(beat))) ** 3
    bars(ctx, p, chart, time, approach, pulse)

    if (flash) {
      ctx.globalAlpha = flash
      ctx.strokeStyle = this.flashColor
      ctx.lineWidth = p.tile * .085
      ctx.stroke(p.target())
      if (!reduced) glow(ctx, p.cx, p.y(1), p.tile * 1.8, p.tile * .74, this.flashColor + 'ad')
      if (this.hit && !reduced && !conserve) {
        ctx.globalAlpha = flash * flash
        ctx.lineWidth = p.tile * .035
        ctx.stroke(p.target(1 + (1 - flash) * .42))
      }
    }

    // Let distant caps emerge from the light. They reach full contrast
    // for the entire approach window, even in a dense run.
    const lead = p.leadTime(approach)
    const tile = (move: Move, remaining: number) => {
      const z = distanceAt(remaining, approach)
      if (z + p.halfLength <= nearZ) return
      const emerge = clamp((lead - remaining) / (lead - approach)) ** 2
      const exit = clamp((h * .91 - p.y(z)) / (h * .076))
      ctx.globalAlpha = emerge * exit
      if (ctx.globalAlpha > .012) this.keys.draw(ctx, p, z, move, arrows)
    }
    let end = round.index
    while (end < round.notes.length && round.notes[end].time - time < lead) end++
    for (let i = end - 1; i >= round.index; i--) {
      const note = round.notes[i]
      tile(note.move, note.time - time)
    }
    while (this.missed.length && distanceAt(this.missed[0].time - time, approach) < nearZ) this.missed.shift()
    for (const note of this.missed) tile(note.move, note.time - time)

    // Short streaks follow the ballistic arc at the strike line. Both
    // ends are sampled in audio time, so the trails don't depend on fps.
    for (const spark of this.particles) {
      const age = (time - spark.born) / 440
      if (age < 0 || age > 1) continue
      const tail = Math.max(0, age - .063)
      const origin = p.cx + Math.sign(spark.x) * p.targetHalfWidth
      const y = (t: number) => p.y(1) + p.tile * (spark.y * t + 1.48 * t * t)
      ctx.globalAlpha = 1 - age
      ctx.strokeStyle = spark.color
      ctx.lineWidth = p.tile * (.036 - .025 * age)
      ctx.beginPath()
      ctx.moveTo(origin + p.tile * spark.x * tail, y(tail))
      ctx.lineTo(origin + p.tile * spark.x * age, y(age))
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
}
