import { glow, seeded } from './canvas.ts'
import { farZ, nearZ, Plane, plate } from './plane.ts'

type Context = CanvasRenderingContext2D
export const cyan = '#29eaff', pink = '#ff3cad'

export function spectrum(ctx: Context, p: Plane) {
  const split = ctx.createLinearGradient(p.cx - p.rail, 0, p.cx + p.rail, 0)
  split.addColorStop(0, cyan)
  split.addColorStop(.5, '#bf92ff')
  split.addColorStop(1, pink)
  return split
}

// One strip of constant width in the floor plane.
function strip(ctx: Context, p: Plane, a: number, b: number, fill: string | CanvasGradient) {
  ctx.beginPath()
  ctx.moveTo(p.x(a, farZ), p.y(farZ))
  ctx.lineTo(p.x(b, farZ), p.y(farZ))
  ctx.lineTo(p.x(b, nearZ), p.y(nearZ))
  ctx.lineTo(p.x(a, nearZ), p.y(nearZ))
  ctx.fillStyle = fill
  ctx.fill()
}

// The static scenery, light spill and track are baked into the sky canvas
// on entry and resize. Only the bars, keys and hit effects scroll each frame.
export function paintRoad(ctx: Context, w: number, h: number) {
  const p = new Plane(w, h)
  const { cx, rail, tile } = p
  const top = p.y(farZ)
  const rand = seeded(427)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#050519')
  sky.addColorStop(.19, '#100c30')
  sky.addColorStop(.55, '#0f0b31')
  sky.addColorStop(1, '#040418')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  glow(ctx, cx, top, w * .36, h * .26, '#882bff8a')
  for (const sign of [-1, 1]) {
    const color = sign < 0 ? cyan : pink
    const wash = sign < 0 ? '#0947ff' : '#ce087e'
    glow(ctx, cx + sign * w * .36, h * .69, w * .425, h * .47, wash + '8c')
    // Stage lights point upward from the outside edge of the runway.
    for (let i = 0; i < 7; i++) {
      const start = cx + sign * rail * (.64 + i * .035)
      const root = p.y(1.9 - i * .095)
      const end = cx + sign * w * (.18 + i * .095)
      const beam = ctx.createLinearGradient(start, root, end, 0)
      beam.addColorStop(0, color + '32')
      beam.addColorStop(.53, color + '0b')
      beam.addColorStop(1, color + '00')
      ctx.beginPath()
      ctx.moveTo(start, root)
      ctx.lineTo(end, 0)
      ctx.lineTo(end + sign * w * (i % 2 ? .012 : .092), 0)
      ctx.fillStyle = beam
      ctx.fill()
    }
  }
  for (let i = 0; i < w * h / 1500; i++) {
    const x = rand() * w, y = rand() * h
    const size = rand() ** 5 * 1.6 + .5
    ctx.globalAlpha = .12 + rand() * .62
    ctx.fillStyle = x < cx ? '#95cfff' : '#edacef'
    ctx.fillRect(x, y, size, size)
  }
  ctx.globalAlpha = 1
  // Fade the outer floor into the dark auditorium.
  const floor = ctx.createLinearGradient(0, top, 0, h)
  floor.addColorStop(0, '#0c072511')
  floor.addColorStop(.46, '#0d0a2444')
  floor.addColorStop(1, '#06051aef')
  ctx.fillStyle = floor
  ctx.fillRect(0, top, w, h)
  const lighting = spectrum(ctx, p)
  const deck = ctx.createLinearGradient(0, top, 0, h)
  deck.addColorStop(0, '#8752dd')
  deck.addColorStop(.054, '#362577')
  deck.addColorStop(.32, '#191442')
  deck.addColorStop(.84, '#0b0a29')
  deck.addColorStop(1, '#05051b')
  const lane = ctx.createLinearGradient(0, top, 0, h)
  lane.addColorStop(0, '#c499ff55')
  lane.addColorStop(.14, '#48309280')
  lane.addColorStop(.65, '#20195080')
  lane.addColorStop(1, '#41237572')
  strip(ctx, p, -rail, rail, deck)
  strip(ctx, p, -tile * 1.34, tile * 1.34, lane)
  for (const sign of [-1, 1]) {
    const side = sign * rail
    const color = sign < 0 ? cyan : pink
    const band = (from: number, to: number, fill: string | CanvasGradient) => strip(ctx, p, from * side, to * side, fill)
    // Thin inlaid guides bracket the key channel. Metal edging and the
    // coloured light tubes converge on exactly the same vanishing point.
    const inner = tile * 1.34 / rail
    band(inner, inner + .006, '#afa8ff49')
    band(inner + .007, inner + .018, '#06082055')
    band(.74, .82, '#02041639')
    band(.815, .819, color + '35')
    band(.92, 1.103, '#100e2d')
    band(.92, .926, color + '9a')
    band(.93, .974, '#242242')
    band(.974, 1.042, '#090920')
    band(1.055, 1.08, '#433266')
    band(1.08, 1.098, '#171332')
    band(1.098, 1.104, color + '90')
    ctx.shadowColor = color
    ctx.shadowBlur = Math.min(h * .038, 38)
    band(.979, 1.039, color + '55')
    ctx.shadowBlur = Math.min(h * .013, 16)
    band(.986, 1.017, color)
    ctx.shadowBlur = 0
    band(.995, 1.004, '#ffffffeb')
    band(1.036, 1.043, color + '9a')
    band(.827, .916, color + '09')
    band(1.11, 1.28, '#050623c2')
    band(1.105, 1.112, color + 'cf')
    band(1.265, 1.272, color + '71')
    // Floor grid beyond the rails, in the road's coordinate system.
    for (let i = 1; i <= Math.ceil(w * farZ / rail); i++) {
      const x = 1.11 + i * .38
      band(x, x + .004, color + '21')
    }
  }
  // Fine inlaid markings at the far end fade into the light.
  glow(ctx, cx, top, rail * 1.3, h * .112, '#7741ffac')
  glow(ctx, cx, top, rail * .63, h * .051, '#ca58ffce')
  glow(ctx, cx, top, rail * .46, h * .017, '#e7edffed')
  glow(ctx, cx, top, rail * .22, h * .006, '#ffffff')
  ctx.fillStyle = lighting
  ctx.fillRect(cx - rail * 1.12 / farZ, top - .65, 2.24 * rail / farZ, 1.3)
}

// The line and the inlaid socket are painted once in front of the moving
// subdivisions. The moving key's center reaches the line at Z=1.
export function paintSocket(ctx: Context, p: Plane) {
  const { cx, rail, tile, targetHalfWidth: width, targetHalfLength: half } = p
  const hit = p.y(1)
  const frame = p.target()
  const split = spectrum(ctx, p)
  glow(ctx, cx, hit, rail * 1.18, tile * .68, '#9350ff9a')
  const line = (halfDepth: number, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill
    ctx.fill(plate(p, 1, rail * 1.019, halfDepth, 0))
  }
  line(.012, '#af55ff82')
  line(.005, split)
  line(.0016, '#fff')
  ctx.shadowBlur = tile * .24
  ctx.shadowColor = '#ab58ff'
  ctx.fillStyle = '#151039'
  ctx.fill(frame)
  ctx.shadowBlur = 0
  ctx.lineWidth = tile * .083
  ctx.strokeStyle = split
  ctx.stroke(frame)
  ctx.lineWidth = tile * .038
  ctx.strokeStyle = '#fff'
  ctx.stroke(frame)
  ctx.lineWidth = tile * .014
  ctx.strokeStyle = '#bf98ff91'
  ctx.stroke(plate(p, 1, width * .94, half * .88, .12))
  for (const sign of [-1, 1]) {
    // Project the two little guide chevrons from the same plane.
    const chevron = (x: number, color: string) => {
      const unit = sign * width
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(p.x(x * unit, 1), hit)
      ctx.lineTo(p.x((x + .166) * unit, 1.019), p.y(1.019))
      ctx.lineTo(p.x((x + .116) * unit, 1), hit)
      ctx.lineTo(p.x((x + .166) * unit, .981), p.y(.981))
      ctx.fill()
    }
    chevron(1.228, sign < 0 ? cyan : pink)
    chevron(1.062, '#ffffff')
  }
}

// Vertical light columns on the two gantries outside the highway. Like
// the floor, the height and horizontal position of each scale with 1/Z.
export function meters(ctx: Context, p: Plane, time: number, pulse: number) {
  const t = time / 1000
  const step = .054
  const pitch = Math.max(7, p.rise * .012)
  for (const sign of [-1, 1]) {
    const edge = sign * 1.26 * p.rail
    const paint = ctx.createLinearGradient(p.cx, 0, p.cx + sign * p.cx, 0)
    paint.addColorStop(.1, '#7655ff60')
    paint.addColorStop(.52, sign < 0 ? '#00eaffc0' : '#ff21c19a')
    paint.addColorStop(1, sign < 0 ? '#205bff70' : '#fe175f72')
    const spectrum = new Path2D()
    const caps = new Path2D()
    for (let i = 0; ; i++) {
      const z = farZ - i * step
      if (z < nearZ || Math.abs(edge) / z > p.cx) break
      const front = Math.max(nearZ, z - step * .74)
      const x = p.x(edge, z), x2 = p.x(edge, front)
      const wave = Math.sin(i * .32 - 3 * t) + .56 * Math.sin(i * 1.61 + t * 2 + sign) + .48 * Math.cos(i * .73 + t * 4)
      const height = p.rise * (.042 + .062 * Math.abs(wave)) * (1 + pulse * .30)
      const segment = (path: Path2D, bottom: number, top: number) => {
        path.moveTo(x, p.y(z, bottom))
        path.lineTo(x2, p.y(front, bottom))
        path.lineTo(x2, p.y(front, top))
        path.lineTo(x, p.y(z, top))
      }
      for (let up = 0; up < height; up += pitch) {
        segment(spectrum, up, Math.min(up + pitch * .72, height))
      }
      segment(caps, height + pitch * .42, height + pitch * .84)
    }
    ctx.fillStyle = paint
    ctx.fill(spectrum)
    ctx.fillStyle = sign < 0 ? '#7eeaffbb' : '#ff9be6aa'
    ctx.fill(caps)
  }
}
