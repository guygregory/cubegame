export function fit(canvas: HTMLCanvasElement, maxRatio = 2) {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  const ratio = Math.min(window.devicePixelRatio || 1, maxRatio)
  const ctx = canvas.getContext('2d')!
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  // Static and dynamic layers may have different backing resolutions.
  // Use the actual rounded dimensions so their logical corners coincide.
  ctx.setTransform(canvas.width / (w || 1), 0, 0, canvas.height / (h || 1), 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

export function surface(w: number, h = w) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')!
}

export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  light.addColorStop(0, color)
  light.addColorStop(1, 'transparent')
  ctx.fillStyle = light
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function seeded(seed: number) {
  return () => {
    seed = Math.imul(1664525, seed) + 1013904223 | 0
    return (seed >>> 0) / 4294967296
  }
}
