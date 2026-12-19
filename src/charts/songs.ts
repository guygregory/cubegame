import { inverse, isMove, type ChartNote, type Difficulty, type SongChart } from '../game/model.ts'

// Positions within a four-bar call. The answer takes the same rhythm and
// undoes the turns in reverse order. Leave space on both sides of a drop.
const rhythms = {
  intro: [4, 8, 12],
  slow: [0, 4, 8, 12],
  step: [0, 2, 4, 8, 10, 12],
  sync: [0, 3, 6, 8, 11, 14],
  half: [0, 2, 4, 6, 8, 10, 12, 14],
  start: [4, 6, 8, 10, 12, 14],
  break: [0, 1, 2, 4, 5, 6, 8, 9, 10, 11],
  shuffle: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14],
  twist: [0, 1, 2, 3, 4, 6, 8, 9, 10, 11, 12, 14],
  pulse: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14],
  run: [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14],
  easyFinale: [0, 2, 4, 6],
  finale: [0, 1, 2, 3, 4, 5, 6],
}

type Phrase = [keyof typeof rhythms, string]
export interface Song {
  id: string
  title: string
  bpm: number
  offsetMs: number
  endMs: number
  previewBeat: number
  easy: Phrase[]
  hard: Phrase[]
}

export const songs: Song[] = [
  {
    id: 'shuffle', title: 'Algorithm Shuffle', bpm: 135, offsetMs: 25, endMs: 146200, previewBeat: 128,
    easy: [
      ['intro', "R U R'"],
      ['slow', "R U R' U'"],
      ['step', "U F U' R U R'"],
      ['step', "R U R' F U F'"],
      ['half', "R U R' U' F U F' U'"],
      ['sync', "U R U' F R F'"],
      ['step', "F U F' R U R'"],
      ['half', "R U F U' R' U F' U'"],
      ['sync', "U R U' F R F'"],
      ['half', "R U R' U' F U F' U'"],
    ],
    hard: [
      ['start', "R U R' L' U' L"],
      ['half', "R U R' U' L' U' L U"],
      ['shuffle', "U R U' L' U F R F' L U'"],
      ['shuffle', "R U R' F D L' U' L B D'"],
      ['twist', "R U R' U' F R L' U' L U B' L"],
      ['pulse', "U R U' D L D' F U F' B' D B"],
      ['shuffle', "F U F' R U L' U' L D R'"],
      ['run', "R U R' U' F R F' L' U' L U B' L B"],
      ['shuffle', "U R U' L' U F R F' L U'"],
      ['run', "R U R' F U F' D L' U' L B' U' B D'"],
    ],
  },
  {
    id: 'twist', title: 'Algorithm Twist', bpm: 135, offsetMs: 35, endMs: 143500, previewBeat: 64,
    easy: [
      ['intro', "U R U'"],
      ['slow', "R U R' U'"],
      ['half', "R U R' U' R U R' U'"],
      ['step', "F R U R' U' F'"],
      ['half', "F U F' U' R U R' U'"],
      ['step', "R U F U' F' R'"],
      ['half', "R U F R' F' U' R U"],
      ['step', "F R U R' U' F'"],
      ['half', "U R U' R' U' F U F'"],
      ['half', "R U R' U' R U R' U'"],
    ],
    hard: [
      ['start', "F R U R' U' F'"],
      ['break', "R U R' U' F R U R' U' F'"],
      ['twist', "F R U R' U' F' B' L' U' L U B"],
      ['break', "L' U' L U R U R' D R D'"],
      ['run', "R U R' U R U R' L' U' L U' L' U' L"],
      ['break', "F D F' D' R U B U' B' R'"],
      ['twist', "R U R' U' R F R' F' L' U' L U"],
      ['pulse', "F R U R' U' F' B' L' U' L U B"],
      ['run', "R U R' U' R D R' F' U' F U F' D' F"],
      ['run', "F R U R' U' F' D B' L' U' L U B D'"],
    ],
  },
  {
    id: 'rhythm', title: 'Twist the Rhythm', bpm: 140, offsetMs: 25, endMs: 146300, previewBeat: 160,
    easy: [
      ['intro', "F U F'"],
      ['step', "R F R' U F U'"],
      ['half', "U F U' F' U R U' R'"],
      ['sync', "F U R U' R' F'"],
      ['half', "R F U F' R' F U' F'"],
      ['half', "U F U' F' U R U' R'"],
      ['sync', "R U R' U F U'"],
      ['half', "F U F' R U R' F U"],
      ['step', "U F U' R F R'"],
      ['half', "F U R U' R' F' U R"],
      ['easyFinale', "R U R' F"],
    ],
    hard: [
      ['start', "F U F' D R D'"],
      ['shuffle', "R F R' U F L' B' L D' B"],
      ['pulse', "U F U' D R D' U' B U L D L'"],
      ['twist', "F U R U' R' F' B D L D' L' B'"],
      ['run', "R F U F' R' D F L' B' U' B L D' B'"],
      ['pulse', "U F U' D R D' U' B U L D L'"],
      ['twist', "R U R' U F U' L' U' L U' B' U"],
      ['run', "F U F' R U R' D B D B' L' U' L D'"],
      ['break', "U F U' R F L' B L D F'"],
      ['run', "F U R U' R' F' U B' D L D' L' B U'"],
      ['finale', "R U R' F R U F'"],
    ],
  },
]

export function chartFor(song: Song, difficulty: Difficulty): SongChart {
  const notes: ChartNote[] = []
  let beat = 0
  for (const [rhythm, notation] of song[difficulty]) {
    const steps = rhythms[rhythm]
    const length = steps[steps.length - 1] < 8 ? 8 : 16
    const moves = notation.split(' ')
    if (steps.length !== moves.length || !moves.every(isMove)) {
      throw new Error(`Invalid phrase in ${song.title} at beat ${beat}`)
    }
    for (const sequence of [moves, moves.slice().reverse().map(inverse)]) {
      sequence.forEach((move, index) => notes.push({ beat: beat + steps[index], move }))
      beat += length
    }
  }
  return { songId: song.id, difficulty, bpm: song.bpm, offsetMs: song.offsetMs, notes }
}
