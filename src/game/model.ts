export const faces = ['U', 'R', 'F', 'D', 'L', 'B'] as const
export const solved = faces.map(face => face.repeat(9)).join('')
export type Face = typeof faces[number]
export type Move = Face | `${Face}'`
export type Difficulty = 'easy' | 'hard'
export interface CubeInput { move: Move; timestampMs: number }

export interface ChartNote {
  beat: number
  move: Move
}

export interface SongChart {
  songId: string
  difficulty: Difficulty
  bpm: number
  offsetMs: number
  notes: ChartNote[]
}

export const colors: Record<Face, string> = {
  U: '#f6faff', R: '#ff4154', F: '#25f398', D: '#ffdb31', L: '#ff842e', B: '#4097ff',
}

export const levels = {
  easy: { perfect: 100, great: 180, good: 280, approach: 3500 },
  hard: { perfect: 75, great: 140, good: 200, approach: 2500 },
}

export function isMove(value: string): value is Move {
  return /^[URFDLB]'?$/.test(value)
}

export function inverse(move: Move): Move {
  const face = move[0] as Face
  return move.length === 1 ? `${face}'` : face
}

export function notation(move: Move) {
  return move.replace("'", '′')
}

export function beatTime(chart: SongChart, beat: number) {
  return chart.offsetMs + beat * 60000 / chart.bpm
}
