import { fit, glow, seeded } from './canvas.ts'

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

  // The floor and highway have independent vanishing points.
  const floor = new Path2D()
  const spacing = Math.max(w / 10, h * 0.16)
  for (let x = -w * 2; x <= w * 2; x += spacing) {
    const offset = x + w * 2 - Math.round(w * 2 / spacing) * spacing
    floor.moveTo(w / 2 + offset * 0.055, horizon)
    floor.lineTo(w / 2 + offset, h)
  }
  for (let i = 0; i < 18; i++) {
    const y = horizon + h * 0.016 * (1.28 ** i - 1)
    floor.moveTo(0, y)
    floor.lineTo(w, y)
  }
  ctx.strokeStyle = spectrum(ctx, w)
  ctx.globalAlpha = 0.24
  ctx.lineWidth = 1.2
  ctx.stroke(floor)
  ctx.globalAlpha = 0.055
  ctx.lineWidth = 5
  ctx.stroke(floor)
  ctx.globalAlpha = 0.85
  ctx.fillStyle = spectrum(ctx, w)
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

export class Stage {
  private background: HTMLCanvasElement
  private bars: HTMLCanvasElement
  private last = -Infinity

  constructor(background: HTMLCanvasElement, bars: HTMLCanvasElement) {
    this.background = background
    this.bars = bars
    this.resize()
  }

  resize() {
    paintStage(this.background)
    this.last = -Infinity
  }

  draw(time: number, reduced: boolean, pulse: number, conserve: boolean) {
    if (time - this.last < (reduced ? Infinity : 1000 / (conserve ? 12 : 30))) return
    this.last = time
    const { ctx, w, h } = fit(this.bars, conserve ? 0.75 : 1.25)
    const rand = seeded(293)
    const horizon = h * 0.565
    const step = Math.max(5, w / 157)
    const t = reduced ? 0 : time / 1000
    const color = spectrum(ctx, w)
    const peaks = new Path2D()
    for (let i = 0; i * step < w; i++) {
      const x = i * step, v = x / w
      const side = Math.min(1, 3.3 * Math.abs(0.5 - v))
      const shape = 0.43 + 0.27 * Math.sin(v * 44 + 1) + 0.19 * Math.sin(v * 90 - 2) + 0.12 * Math.cos(v * 190)
      const movement = 0.84 + 0.16 * Math.sin(i * 4 + t * 4) + 0.11 * Math.sin(i + t * 2.5)
      const height = (0.04 + Math.abs(shape) * 0.17 + rand() ** 2 * 0.085) * h * movement * (0.3 + side * 0.7) * (1 + pulse * 0.18)
      peaks.rect(x, horizon - height, step * 0.62, height)
    }
    ctx.fillStyle = color
    ctx.globalAlpha = 0.74
    ctx.fill(peaks)
    ctx.globalAlpha = 0.26
    ctx.save()
    ctx.translate(0, horizon * 1.6)
    ctx.scale(1, -0.6)
    ctx.fill(peaks)
    ctx.restore()

    // Segment the spectrum and dissolve the reflection into the grid.
    ctx.globalCompositeOperation = 'destination-out'
    ctx.globalAlpha = 1
    const pitch = Math.max(4, step * 0.64)
    for (let y = horizon; y > 0; y -= pitch) ctx.fillRect(0, y, w, 1.2)
    const fade = ctx.createLinearGradient(0, horizon - h * 0.26, 0, horizon + h * 0.09)
    fade.addColorStop(0, '#0006')
    fade.addColorStop(0.72, '#0000')
    fade.addColorStop(1, '#000')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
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
