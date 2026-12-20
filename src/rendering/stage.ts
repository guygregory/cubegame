import { meters, paintRoad, paintSocket } from './road.ts'
import { Plane } from './plane.ts'
import { fit, glow, seeded, surface } from './canvas.ts'

const tau = Math.PI * 2

function spectrum(ctx: CanvasRenderingContext2D, w: number) {
  const colors = ctx.createLinearGradient(0, 0, w, 0)
  colors.addColorStop(0, '#1450ff')
  colors.addColorStop(0.17, '#13e5ff')
  colors.addColorStop(0.35, '#6073ff')
  colors.addColorStop(0.5, '#b577ff')
  colors.addColorStop(0.7, '#d243ff')
  colors.addColorStop(0.84, '#ff1c96')
  colors.addColorStop(1, '#a32bff')
  return colors
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  glow(ctx, x, y, r * 1.5, r * 1.5, color + '91')
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x, y, x + r * 0.8, y)
  ctx.quadraticCurveTo(x, y, x, y + r)
  ctx.quadraticCurveTo(x, y, x - r * 0.8, y)
  ctx.quadraticCurveTo(x, y, x, y - r)
  ctx.fill()
}

function paintStage(canvas: HTMLCanvasElement) {
  const { ctx, w, h } = fit(canvas, 1.6)
  const rand = seeded(667)
  const horizon = h * 0.565
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#05061b')
  sky.addColorStop(0.33, '#0c0b30')
  sky.addColorStop(0.565, '#261166')
  sky.addColorStop(0.567, '#140c42')
  sky.addColorStop(1, '#040516')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, w / 2, horizon * 0.88, w * 0.39, h * 0.48, '#4020b9a0')
  glow(ctx, w * 0.23, horizon, w * 0.44, h * 0.34, '#005dff96')
  glow(ctx, w * 0.8, horizon, w * 0.46, h * 0.33, '#db087875')
  glow(ctx, w * 0.36, horizon * 0.95, w * 0.3, h * 0.19, '#0a89e687')
  glow(ctx, w * 0.64, horizon * 0.95, w * 0.3, h * 0.19, '#c007c760')

  // Fine distant stars, then larger motes and radial light trails.
  for (let i = 0; i < w * h / 1100; i++) {
    const x = rand() * w, y = rand() * h
    const r = rand() ** 4 * 1.2 + 0.32
    ctx.fillStyle = x < w / 2 ? '#79c5ff' : '#ff95f8'
    ctx.globalAlpha = (0.18 + rand() * 0.65) * (y > horizon ? 0.4 : 1)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
  }
  for (let i = 0; i < 95; i++) {
    const x = rand() * w, y = rand() * h
    const color = x < w / 2 ? '#41cbff' : '#fc45f2'
    ctx.globalAlpha = rand() * 0.65 + 0.14
    if (i % 3 === 0) star(ctx, x, y, 2 + rand() * 5, color)
    else {
      const speed = (0.03 + rand() * 0.23)
      const x2 = x + (x - w / 2) * speed, y2 = y + (y - horizon) * speed
      const g = ctx.createLinearGradient(x, y, x2, y2)
      g.addColorStop(0, 'transparent')
      g.addColorStop(1, color + '9a')
      ctx.strokeStyle = g
      ctx.lineWidth = rand() * 1.6 + 0.3
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1

  // Lines on the menu stage recede toward the center of the skyline.
  // Equally spaced floor tiles have reciprocal spacing on screen.
  const floor = new Path2D()
  const spacing = Math.max(w / 9, h * .164)
  const sides = Math.ceil(2 * w / spacing)
  for (let i = -sides; i <= sides; i++) {
    floor.moveTo(w / 2, horizon)
    floor.lineTo(w / 2 + spacing * i, h)
  }
  const gridColor = spectrum(ctx, w)
  ctx.strokeStyle = gridColor
  ctx.globalAlpha = 0.24
  ctx.lineWidth = 1.2
  ctx.stroke(floor)
  ctx.globalAlpha = 0.055
  ctx.lineWidth = 5
  ctx.stroke(floor)
  ctx.fillStyle = gridColor
  for (let i = 0; i < 24; i++) {
    const z = 1.1 + i * .34
    const y = horizon + (h - horizon) / z
    ctx.globalAlpha = .41 / z
    ctx.fillRect(0, y, w, 1.4)
    ctx.globalAlpha = .055 / z
    ctx.fillRect(0, y - 2, w, 5.4)
  }
  ctx.globalAlpha = 0.85
  ctx.fillRect(0, horizon, w, 1.6)
  glow(ctx, w / 2, horizon, w * 0.65, h * 0.09, '#522cffc9')
  ctx.globalAlpha = 1
  glow(ctx, w / 2, horizon * 0.82, h * 0.32, h * 0.28, '#6413c066')

  ctx.globalCompositeOperation = 'source-over'
  const shade = ctx.createRadialGradient(w / 2, horizon, 0, w / 2, horizon, Math.hypot(w / 2, horizon))
  shade.addColorStop(0.45, 'transparent')
  shade.addColorStop(1, '#030310bf')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, w, h)
}

// Bake the menu's segmented lights and their reflection only once.
// Each bar samples a single column. The visible height changes with time.
function lights(columns: number, h: number, pitch: number) {
  const ctx = surface(columns, Math.ceil(.54 * h))
  const base = .44 * h
  ctx.fillStyle = spectrum(ctx, columns)
  ctx.globalAlpha = .74
  ctx.fillRect(0, 0, columns, base)
  ctx.globalAlpha = .26
  ctx.fillRect(0, base, columns, h * .1)
  ctx.globalAlpha = 1
  for (let y = base; y > 0; y -= pitch) ctx.clearRect(0, y, columns, 1.2)
  const fade = ctx.createLinearGradient(0, base - h * .26, 0, base + h * .09)
  fade.addColorStop(0, '#0006')
  fade.addColorStop(.72, '#0000')
  fade.addColorStop(1, '#000')
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, columns, ctx.canvas.height)
  return ctx.canvas
}

export class Stage {
  private background: HTMLCanvasElement
  private bars: HTMLCanvasElement
  private last = -Infinity
  private playfield = false
  private lights?: HTMLCanvasElement

  constructor(background: HTMLCanvasElement, bars: HTMLCanvasElement) {
    this.background = background
    this.bars = bars
    this.resize()
  }

  setPlayfield(playing: boolean) {
    if (this.playfield === playing) return
    this.playfield = playing
    this.resize()
  }

  resize() {
    this.lights = undefined
    if (this.playfield) {
      const { ctx, w, h } = fit(this.background, 1.6)
      if (!w || !h) return
      paintRoad(ctx, w, h)
      paintSocket(ctx, new Plane(w, h))
    } else paintStage(this.background)
    this.last = -Infinity
  }

  draw(time: number, reduced: boolean, pulse: number, conserve: boolean) {
    if (time - this.last < (reduced ? Infinity : 1000 / (conserve ? 12 : 30) - .5)) return
    this.last = time
    const { ctx, w, h } = fit(this.bars, conserve ? 0.75 : 1.25)
    if (!w || !h) return
    if (this.playfield) return meters(ctx, new Plane(w, h), reduced ? 0 : time, pulse)
    const rand = seeded(293)
    const horizon = h * 0.565
    const step = Math.max(5, w / 157)
    const t = reduced ? 0 : time / 1000
    const color = spectrum(ctx, w)
    this.lights ??= lights(Math.ceil(w / step), h, Math.max(4, step * .64))
    ctx.imageSmoothingEnabled = false
    for (let i = 0; i * step < w; i++) {
      const x = i * step, v = x / w
      const side = Math.min(1, 3.3 * Math.abs(0.5 - v))
      const shape = 0.43 + 0.27 * Math.sin(v * 44 + 1) + 0.19 * Math.sin(v * 90 - 2) + 0.12 * Math.cos(v * 190)
      const movement = 0.84 + 0.16 * Math.sin(i * 4 + t * 4) + 0.11 * Math.sin(i + t * 2.5)
      const height = (0.04 + Math.abs(shape) * 0.17 + rand() ** 2 * 0.085) * h * movement * (0.3 + side * 0.7) * (1 + pulse * 0.18)
      const span = height + Math.min(h * .1, height * .6)
      ctx.drawImage(this.lights, i, .44 * h - height, 1, span, x, horizon - height, step * .62, span)
    }
    ctx.imageSmoothingEnabled = true
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 80; i++) {
      const x = w * rand()
      const y = horizon - (rand() + t * 0.05) % 1 * h * 0.45
      const size = rand() ** 2 * 3 + 0.7
      ctx.globalAlpha = (0.58 + Math.sin(i * 23 + t * 2) * 0.42) * (1 - (horizon - y) / h)
      ctx.fillStyle = color
      ctx.fillRect(x, y, size, size)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}
