import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartFor, songs } from '../src/charts/songs.ts'
import { beatTime, faces, inverse, isMove, levels } from '../src/game/model.ts'
import { Round, grade } from '../src/game/round.ts'
import { solved, solvedReference, turnFacelets } from '../src/rendering/cube.ts'
import { direction } from '../src/rendering/cues.ts'
import { distanceAt, farZ, nearZ, Plane, strike, travel } from '../src/rendering/plane.ts'

const screens = [[320, 568], [390, 844], [768, 1024], [1280, 800], [2560, 1080], [812, 375]]
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`)

function shortRound(difficulty = 'easy') {
  return new Round({
    songId: 'test', difficulty, bpm: 120, offsetMs: 15,
    notes: [{ move: 'U', beat: 2 }, { move: "R'", beat: 4 }],
  })
}

test('Singmaster facelets follow GAN order, including turn direction', () => {
  // The F R example from gan-web-bluetooth's toKociembaFacelets documentation.
  assert.equal(['F', 'R'].reduce(turnFacelets, solved), 'UUFUUFLLFUUURRRRRRFFRFFDFFDRRBDDBDDBLLDLLDLLDLBBUBBUBB')
  assert.equal(turnFacelets(solved, 'R'), 'UUFUUFUUF' + 'RRRRRRRRR' + 'FFDFFDFFD' + 'DDBDDBDDB' + 'LLLLLLLLL' + 'UBBUBBUBB')
  assert.equal(turnFacelets(solved, 'U'), 'UUUUUUUUU' + 'BBBRRRRRR' + 'RRRFFFFFF' + 'DDDDDDDDD' + 'FFFLLLLLL' + 'LLLBBBBBB')
  const markers = Array.from({ length: 54 }, (_, i) => String.fromCharCode(65 + i)).join('')
  for (const face of faces) {
    const after = turnFacelets(markers, face)
    assert.equal([...after].filter((char, i) => char !== markers[i]).length, 20)
    assert.equal(turnFacelets(after, inverse(face)), markers)
    assert.equal([face, face, face, face].reduce(turnFacelets, markers), markers)
  }
  for (const illegal of ['x', 'R2', 'B3', 'Fw', 'U U', '', "U''", ' L']) assert.equal(isMove(illegal), false)
})

test('a solved reference follows stickers across all six faces and later GAN snapshots', () => {
  let reported = ['L', 'F', "D'", 'U', "R'", 'B'].reduce(turnFacelets, solved)
  const correct = solvedReference(reported)
  let actual = solved
  assert.equal(correct(reported), actual)
  for (const move of [...faces, ...faces.map(inverse)]) {
    actual = turnFacelets(actual, move)
    reported = turnFacelets(reported, move)
    assert.equal(correct(reported), actual)
  }
})

test('turn hints follow physical sticker motion from a white-up, green-front grip', () => {
  // Track a sticker on the green face. For B, look through the cube at
  // the top of the back layer, reversing its face-on winding.
  const markers = Array.from({ length: 54 }, (_, i) => String.fromCharCode(65 + i)).join('')
  for (const [face, start, destinations] of [
    ['U', 19, { left: 37, right: 10 }], ['D', 25, { left: 43, right: 16 }],
    ['R', 23, { up: 5, down: 32 }], ['L', 21, { up: 3, down: 30 }],
    ['F', 19, { cw: 23, ccw: 21 }], ['B', 46, { cw: 48, ccw: 50 }],
  ]) {
    for (const move of [face, inverse(face)]) {
      assert.equal(turnFacelets(markers, move).indexOf(markers[start]), destinations[direction(move)], move)
    }
  }
})

test('track, target and tile corners share a vanishing point and a strike line', () => {
  for (const [width, height] of screens) {
    const p = new Plane(width, height)
    close(p.y(1), strike * height)
    close(p.y(nearZ), height)
    assert.ok(p.y(farZ) > 0 && p.y(farZ) < p.y(1))
    assert.ok(p.targetHalfWidth > p.tile && p.targetHalfLength > p.halfLength)
    assert.ok(p.y(1 - p.targetHalfLength) < .88 * height)
    for (const edge of [p.rail, p.tile, p.targetHalfWidth]) {
      for (const z of [nearZ, 1 - p.targetHalfLength, 1, 1 + p.targetHalfLength, farZ]) {
        close(p.z(p.y(z)), z)
        close((p.x(edge, z) - p.cx) / (p.y(z) - p.sky), edge / p.rise)
        close(p.x(edge, z) + p.x(-edge, z), width)
      }
    }
    assert.ok(p.x(p.targetHalfWidth, 1 - p.targetHalfLength) > p.x(p.targetHalfWidth, 1 + p.targetHalfLength))
  }
})

for (const difficulty of ['easy', 'hard']) {
  const windows = levels[difficulty]
  test(`${difficulty} has constant world speed and smooth acceleration on screen`, () => {
    const { approach, good } = windows
    const p = new Plane(1280, 800)
    let lastStep = 0
    for (let t = approach; t >= -good; t -= 10) {
      const z = distanceAt(t, approach)
      const next = distanceAt(t - 10, approach)
      close(z - next, 10 / travel(approach))
      const step = p.y(next) - p.y(z)
      assert.ok(step > lastStep)
      lastStep = step
    }
  })
  test(`${difficulty} windows are symmetric with inclusive boundaries`, () => {
    for (const sign of [-1, 1]) {
      for (const [distance, expected] of [
        [0, 'perfect'], [windows.perfect, 'perfect'], [windows.perfect + 1, 'great'],
        [windows.great, 'great'], [windows.great + 1, 'good'], [windows.good, 'good'],
      ]) {
        const round = shortRound(difficulty)
        assert.equal(round.turn('U', 1015 + distance * sign).judgement, expected)
        assert.equal(round.index, 1)
      }
    }
    const round = shortRound(difficulty)
    assert.equal(round.turn('U', 1015 - windows.good - 1).judgement, 'wrong')
    assert.equal(round.index, 0)
    assert.equal(round.advance(1015 + windows.good), undefined)
    assert.equal(round.advance(1016 + windows.good).judgement, 'miss')
    assert.equal(round.index, 1)
    assert.equal(round.advance(20000).judgement, 'miss')
    assert.equal(round.counts.miss, 2)
    assert.equal(round.advance(24000), undefined)
  })

  for (const song of songs) {
    const chart = chartFor(song, difficulty)
    const title = `${song.title} (${difficulty})`
    test(`${title} leaves any starting state intact after each phrase`, () => {
      const state = ['R', 'F', 'U', "B'", 'D', 'L'].reduce(turnFacelets, solved)
      const distinct = Array.from({ length: 54 }, (_, i) => String.fromCharCode(128 + i)).join('')
      assert.ok(chart.notes.length > 100)
      assert.deepEqual(chartFor(song, difficulty), chart)
      assert.deepEqual(new Set(chart.notes.map(note => note.move[0])), new Set(difficulty === 'easy' ? 'RUF' : faces))
      for (const note of chart.notes) assert.ok(isMove(note.move))
      song[difficulty].forEach((_, i) => {
        const phrase = chart.notes.filter(note => Math.floor(note.beat / 32) === i).map(note => note.move)
        assert.ok(phrase.length)
        assert.equal(phrase.reduce(turnFacelets, state), state)
        assert.equal(phrase.reduce(turnFacelets, distinct), distinct)
      })
    })

    test(`${title} reaches the receptor on time without overlapping tiles`, () => {
      const { notes } = new Round(chart)
      const { approach } = windows
      assert.ok(notes[0].time >= 1600)
      assert.ok(notes.at(-1).time + windows.good + 300 < song.endMs)
      const gaps = new Set(notes.slice(1).map((note, i) => note.beat - notes[i].beat))
      for (const gap of gaps) {
        assert.ok(gap >= (difficulty === 'easy' ? 2 : 1))
        const separation = gap * 60000 / song.bpm
        assert.ok(separation > 2 * windows.good)
        for (const [width, height] of screens) {
          const p = new Plane(width, height)
          const lead = p.leadTime(approach)
          close(distanceAt(lead, approach) + p.halfLength, farZ)
          for (let remaining = -windows.good; remaining + separation <= lead; remaining += 10) {
            const near = distanceAt(remaining, approach)
            const far = distanceAt(remaining + separation, approach)
            assert.ok(p.y(near + p.halfLength) > p.y(far - p.halfLength))
          }
        }
      }
      for (const fps of [24, 30, 60, 120, 144]) {
        for (const note of notes) {
          const frame = 1000 / fps
          const before = Math.floor(note.time / frame) * frame
          assert.ok(distanceAt(note.time - before, approach) >= 1 - 1e-9)
          assert.ok(distanceAt(note.time - before - frame, approach) <= 1 + 1e-9)
          assert.equal(distanceAt(note.time - beatTime(chart, note.beat), approach), 1)
        }
      }
    })

    test(`${title} perfect and imperfect full runs`, () => {
      const perfect = new Round(chart)
      const mixed = new Round(chart)
      let expected = 0
      perfect.notes.forEach(({ move, time }, i) => {
        const n = i + 1
        assert.equal(perfect.turn(move, time).judgement, 'perfect')
        const multiplier = n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4
        expected += 1000 * multiplier
        assert.equal(perfect.score, expected)
        assert.equal(perfect.multiplier, multiplier)
        if (i % 5 === 0) return
        if (i % 5 === 1) mixed.turn(inverse(move), time - 60)
        mixed.turn(move, time + (i % 5 === 2 ? windows.great : i % 5 === 3 ? -windows.good + 1 : 0))
      })
      mixed.advance(song.endMs)
      assert.equal(perfect.fullCombo, true)
      assert.equal(perfect.success, 100)
      assert.equal(perfect.accuracy, 100)
      assert.equal(grade(perfect.accuracy), 'S')
      assert.equal(perfect.longest, chart.notes.length)
      assert.equal(mixed.fullCombo, false)
      assert.equal(mixed.longest, 4)
      assert.equal(mixed.counts.miss, Math.ceil(chart.notes.length / 5))
      assert.equal(mixed.index, chart.notes.length)
      assert.equal(mixed.success, 100 * (chart.notes.length - mixed.counts.miss) / chart.notes.length)
      assert.ok(mixed.score > 0 && mixed.score < perfect.score)
      assert.ok(mixed.accuracy > 55 && mixed.accuracy < 70)
    })
  }
}

test('a wrong face or direction breaks the combo and can be corrected', () => {
  const round = shortRound()
  assert.equal(round.success, 0)
  round.turn('U', 1015)
  assert.equal(round.turn('F', 1915).judgement, 'wrong')
  assert.equal(round.turn('R', 2015).judgement, 'wrong')
  assert.equal(round.index, 1)
  assert.equal(round.combo, 0)
  assert.equal(round.turn("R'", 2165).judgement, 'great')
  assert.equal(round.score, 1750)
  assert.equal(round.success, 100)
  assert.equal(round.accuracy, 87.5)
  assert.equal(round.fullCombo, false)
  assert.equal(round.longest, 1)
  assert.equal(round.turn("R'", 2200), undefined)
})

test('a delayed frame can skip several notes but never loses a valid new hit', () => {
  const round = shortRound()
  round.turn("R'", 2015)
  assert.deepEqual(round.counts, { perfect: 1, great: 0, good: 0, miss: 1 })
  assert.equal(round.accuracy, 50)
  assert.equal(round.score, 1000)
})

test('grade thresholds', () => {
  assert.deepEqual([100, 95, 94.99, 90, 89, 80, 79, 70, 69, 0].map(grade), ['S', 'S', 'A', 'A', 'B', 'B', 'C', 'C', 'D', 'D'])
})
