import type { Face, Move } from '../game/model.ts'

// Follow the stickers across the green face, holding white up. For a back
// turn the viewer sees the opposite winding through the front of the cube.
const clockwise = { U: 'left', R: 'up', F: 'cw', D: 'right', L: 'down', B: 'ccw' } as const
const opposite = { left: 'right', right: 'left', up: 'down', down: 'up', cw: 'ccw', ccw: 'cw' } as const

export function direction(move: Move) {
  const normal = clockwise[move[0] as Face]
  return move.length === 1 ? normal : opposite[normal]
}

// A single set of vector paths for the highway, grip check and instructions.
// The six faint squares are the two stationary rows or columns.
export function cue(move: Move) {
  const face = move[0]
  const arrow = direction(move)
  if (arrow === 'cw' || arrow === 'ccw') {
    return {
      grid: '',
      arrow: 'M27.7 9A13.1 13.1 0 1 0 28 22H21.3A8.1 8.1 0 1 1 22.8 11L18 13L30 18L31 6Z',
      matrix: arrow === 'cw' ? [1, 0, 0, 1, 0, 0] : [-1, 0, 0, 1, 32, 0],
    }
  }
  const vertical = face === 'R' || face === 'L'
  const far = face === 'R' || face === 'D'
  const reverse = arrow === 'up' || arrow === 'left'
  const grid = [0, 1, 2].flatMap(i => [0, 1].map(j =>
    `M${2 + i * 10} ${(far ? 1 : 17) + j * 8}h8v6h-8z`)).join('')
  return {
    grid, arrow: `M1 ${far ? 21 : 5}h18v-4l12 7-12 7v-4H1Z`,
    matrix: vertical ? [0, reverse ? -1 : 1, 1, 0, 0, reverse ? 32 : 0]
      : [reverse ? -1 : 1, 0, 0, 1, reverse ? 32 : 0, 0],
  }
}

export function cueIcon(move: Move) {
  const { arrow, grid, matrix } = cue(move)
  return `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
    <g transform="matrix(${matrix.join(' ')})"><path d="${grid}" opacity=".32"/><path d="${arrow}"/></g></svg>`
}
