import { beatTime, levels, type Move, type SongChart } from './model.ts'

export const points = { perfect: 1000, great: 750, good: 400, miss: 0 }
export type Judgement = keyof typeof points
export interface Feedback {
  judgement: Judgement | 'wrong'
  move: Move
  delta: number
}

export function grade(accuracy: number) {
  return accuracy >= 95 ? 'S' : accuracy >= 90 ? 'A' : accuracy >= 80 ? 'B' : accuracy >= 70 ? 'C' : 'D'
}

// Windows never overlap on the authored charts. A wrong turn leaves the
// current note available until its late edge, but breaks a full combo.
export class Round {
  readonly notes
  readonly windows
  readonly counts = { perfect: 0, great: 0, good: 0, miss: 0 }
  index = 0
  score = 0
  combo = 0
  longest = 0
  wrong = 0

  constructor(chart: SongChart) {
    this.notes = chart.notes.map(note => ({ ...note, time: beatTime(chart, note.beat) }))
    this.windows = levels[chart.difficulty]
  }

  get multiplier() {
    return this.combo >= 50 ? 4 : this.combo >= 25 ? 3 : this.combo >= 10 ? 2 : 1
  }

  get success() {
    const { perfect, great, good } = this.counts
    return this.index ? 100 * (perfect + great + good) / this.index : 0
  }

  // Letter grades still use timing-weighted points before multipliers.
  get accuracy() {
    const { perfect, great, good } = this.counts
    return this.index ? (perfect * points.perfect + great * points.great + good * points.good) / (10 * this.index) : 0
  }

  get fullCombo() {
    return this.wrong === 0 && this.combo === this.notes.length
  }

  advance(time: number): Feedback | undefined {
    let missed: Feedback | undefined
    while (this.index < this.notes.length && time > this.notes[this.index].time + this.windows.good) {
      const note = this.notes[this.index++]
      this.counts.miss++
      this.combo = 0
      missed = { judgement: 'miss', move: note.move, delta: time - note.time }
    }
    return missed
  }

  turn(move: Move, time: number): Feedback | undefined {
    const missed = this.advance(time)
    const note = this.notes[this.index]
    if (!note) return missed
    const delta = time - note.time
    const error = Math.abs(delta)
    if (note.move !== move || error > this.windows.good) {
      this.combo = 0
      this.wrong++
      return { judgement: 'wrong', move, delta }
    }
    const judgement = error <= this.windows.perfect ? 'perfect' : error <= this.windows.great ? 'great' : 'good'
    this.index++
    this.counts[judgement]++
    this.combo++
    this.longest = Math.max(this.longest, this.combo)
    this.score += points[judgement] * this.multiplier
    return { judgement, move, delta }
  }
}
