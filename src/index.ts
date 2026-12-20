import '@fontsource/saira/latin-900-italic.css'
import '@fontsource/saira/latin-900.css'
import '@fontsource/space-grotesk/latin-500.css'
import '@fontsource/space-grotesk/latin-700.css'
import './style.css'

import { Sound } from './audio/sound.ts'
import { connectGanCube } from 'gan-web-bluetooth'
import { Cube, macAddress } from './bluetooth/cube.ts'
import { chartFor, songs } from './charts/songs.ts'
import { beatTime, type Difficulty, type SongChart } from './game/model.ts'
import { Round, type Feedback } from './game/round.ts'
import { CubeView } from './rendering/cube.ts'
import { Highway } from './rendering/highway.ts'
import { Stage } from './rendering/stage.ts'
import * as ui from './screens/ui.ts'
import { el, write, type Panel } from './screens/ui.ts'

interface Session {
  chart: SongChart
  round: Round
  preview: boolean
  start: number
  end: number
  frameMs: number
  pausedAt?: number
}

let panel: Panel = 'home'
let song = songs[0]
let level: Difficulty = 'easy'
let gripStep = 0
let session: Session | undefined
let busy = false
let offset = 0
let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const arrows = { easy: true, hard: false }
for (const difficulty of ['easy', 'hard'] as const) {
  try {
    const saved = localStorage.getItem('cubegame.arrows.' + difficulty)
    if (saved === 'true' || saved === 'false') arrows[difficulty] = saved === 'true'
  } catch { /* Use defaults when storage is unavailable. */ }
}

const sound = new Sound()
let model = new CubeView()
const stage = new Stage(el('#sky'), el('#spectrum'))
const highway = new Highway(el('#highway'))
const hero = el<HTMLCanvasElement>('#hero')
const live = el<HTMLCanvasElement>('#live')
const dialog = el<HTMLDialogElement>('dialog')
const progress = el('#progress')
const simulate = import.meta.env.DEV && new URLSearchParams(location.search).has('sim')

const cube = new Cube({
  faces: state => model.reset(state),
  gyro: orientation => model.orient(orientation),
  turn(input, recovered, alreadyShown) {
    const { move, timestampMs } = input
    if (!alreadyShown) model.turn(move, (panel === 'home' || panel === 'grip') && !reduced && !recovered)
    if (panel === 'grip' && dialog.open) {
      ui.confirmSolved(false)
      return
    }
    if (recovered) return
    if (panel === 'grip' && gripStep < 2) {
      gripStep = gripStep === 1 && move === "R'" ? 2 : move === 'R' ? 1 : 0
      ui.grip(gripStep, move)
    }
    if (!session || session.preview || session.pausedAt !== undefined) return
    const { elapsed, position } = sound.clock(timestampMs)
    if (elapsed < 0) return
    const feedback = session.round.turn(move, position - offset)
    if (feedback) respond(feedback, position)
  },
  disconnected() {
    ui.device('')
    if (session && !session.preview) {
      if (session.pausedAt !== undefined) ui.paused(false)
      else pause()
    } else {
      if (panel === 'grip') show('home')
      if (!busy && dialog.open) ui.close()
      ui.toast('Cube disconnected')
    }
  },
})

function select() {
  ui.selection(song, level, chartFor(song, level).notes.length, arrows[level])
}

function setArrows(enabled: boolean) {
  arrows[level] = enabled
  ui.arrowSwitch(enabled)
  try {
    localStorage.setItem('cubegame.arrows.' + level, String(enabled))
  } catch { /* The choice still works for this session. */ }
}

function show(next: Panel) {
  if (panel === 'grip' && next === 'songs') model.center()
  panel = next
  stage.setPlayfield(next === 'playfield')
  if (next !== 'playfield') {
    sound.stop()
    session = undefined
  }
  if (next === 'grip') {
    model.center()
    gripStep = 0
    ui.grip(0)
  }
  if (next === 'songs') select()
  ui.show(next)
}

async function connect() {
  if (busy) return
  if (cube.name) return show('songs')
  if (!simulate && !navigator.bluetooth) {
    ui.problem('Bluetooth unavailable', window.isSecureContext
      ? 'Pairing needs Web Bluetooth. Use Chrome or Edge on a supported desktop, or Chrome on Android. You can still preview the tracks here.'
      : 'Bluetooth requires a secure page. Open this game over HTTPS or on localhost.', !!session)
    return
  }
  busy = true
  // Each new connection has its own gyro reference, including reconnects.
  model = new CubeView()
  ui.busy('Pairing cube', 'Wake your GAN cube with a turn, then choose it in the Bluetooth picker.')
  try {
    if (import.meta.env.DEV && simulate) {
      await cube.connect((await import('./bluetooth/simulator.ts')).simulator)
    } else {
      await cube.connect(() => connectGanCube(macAddress))
    }
    ui.device(cube.name)
    if (session) {
      write('#live-status span', cube.name)
      ui.paused(true)
    } else show('grip')
  } catch (error) {
    if (error instanceof DOMException && ['NotFoundError', 'AbortError'].includes(error.name)) {
      closeModal()
    } else {
      const message = error instanceof Error && !(error instanceof DOMException) ? error.message
        : 'Check that Bluetooth is enabled and your cube is awake and disconnected from other apps. Then try again.'
      ui.problem('Pairing failed', message, !!session)
    }
  } finally {
    busy = false
  }
}

async function alignCube(action: 'refresh' | 'solved' | 'reset-gan') {
  if (panel !== 'grip' || !cube.name || busy) return
  const reset = action === 'reset-gan'
  if (reset && !dialog.querySelector('#confirm-solved:checked')) return
  busy = true
  ui.busy(reset ? 'Resetting GAN cube' : 'Reading cube', 'Hold white up and green toward you. Keep the cube still.')
  try {
    if (reset) await cube.resetToSolved()
    else await cube.refresh()
    if (!cube.name) return
    model.align(action === 'solved')
    gripStep = 0
    ui.grip(0)
    ui.close()
    const message = { 'reset-gan': 'GAN cube reports solved.', solved: 'Solved position set.', refresh: 'View refreshed.' }
    write('#grip-message', message[action] + ' Try R then R′.')
  } catch {
    if (!cube.name) return
    if (reset) ui.problem('Reset unverified', 'CubeGame couldn’t confirm the stored pattern. Reconnect and check the cube in the GAN app.', false)
    else ui.problem('Couldn’t read cube', 'Wake your cube with a turn and try again.', false)
  } finally {
    if (!cube.name) ui.close()
    busy = false
  }
}

async function play(preview = false, resume = false) {
  if (busy) return
  if (!preview && !cube.name) return connect()
  if (!preview) model.center()
  busy = true
  ui.busy('Loading track', song.title)
  try {
    const unlocked = sound.unlock()
    const fonts = document.fonts.load('900 100px Saira')
    const [buffer] = await Promise.all([sound.load(song), unlocked, fonts])
    if (!preview && !cube.name) {
      if (session) ui.paused(false)
      else ui.problem('Cube disconnected', 'Reconnect to start playing.', false)
      return
    }
    if (document.hidden) return closeModal()
    const chart = chartFor(song, level)
    const start = preview ? beatTime(chart, song.previewBeat - 4) : 0
    const end = preview ? beatTime(chart, song.previewBeat + 32) : song.endMs
    if (preview) chart.notes = chart.notes.filter(n => n.beat >= song.previewBeat && beatTime(chart, n.beat) < end)
    const current = resume && session ? session : { chart, round: new Round(chart), start, end, preview, frameMs: -Infinity }
    sound.play(buffer, current.pausedAt ?? start, end, 60000 / chart.bpm, !preview)
    delete current.pausedAt
    session = current
    sampleStart = frames = 0
    conserve = false
    highway.reset()
    ui.prepareHud(song, level, preview, cube.name)
    ui.stats(current.round)
    show('playfield')
  } catch {
    ui.problem('Track unavailable', 'Could not start the song. Check your connection and browser audio settings, then try again.', !!session)
  } finally {
    busy = false
  }
}

function pause() {
  if (!session || session.pausedAt !== undefined) return
  if (session.preview) return show('songs')
  const { position, from } = sound.clock()
  session.pausedAt = Math.min(session.end - 1, Math.max(from, position))
  session.frameMs = -Infinity // Resume has a new count-in.
  sound.stop()
  ui.paused(!!cube.name)
}

function respond(event: Feedback, time: number) {
  if (!session) return
  highway.feedback(event, time, reduced, offset)
  ui.stats(session.round)
  ui.feedback(event, reduced, session.round.combo)
  if (event.judgement !== 'miss' && event.judgement !== 'wrong') sound.hit(event.judgement === 'perfect')
}

function update(current: Session, time: number, elapsed: number) {
  const { round, chart, preview, start, end } = current
  const beatMs = 60000 / chart.bpm
  if (time >= end) {
    if (preview) return show('songs')
    round.advance(end)
    ui.results(song, level, round)
    return show('results')
  }
  let countdown = ''
  if (!preview && elapsed < 0) countdown = ['GO!', '1', '2', '3'][Math.min(3, Math.floor(-elapsed / beatMs))]
  write('#countdown', countdown)
  if (elapsed >= 0) {
    if (preview) {
      // Watch-only excerpt. It cannot generate a score or accept turns.
      while (round.notes[round.index]?.time <= time) {
        const note = round.notes[round.index++]
        highway.feedback({ judgement: 'perfect', move: note.move, delta: 0 }, note.time, reduced)
      }
    } else {
      const missed = round.advance(time - offset)
      if (missed) respond(missed, time)
    }
  }
  progress.style.transform = `scaleX(${Math.max(0, (time - start) / (end - start))})`
  highway.draw(chart, round, time, reduced, conserve, arrows[chart.difficulty])
}

function closeModal() {
  ui.close()
  if (session?.pausedAt !== undefined) ui.paused(!!cube.name)
}

function setMotion(value: boolean) {
  if (value !== reduced) stage.resize()
  reduced = value
  document.body.classList.toggle('reduced', value)
}

document.addEventListener('click', event => {
  const target = (event.target as HTMLElement).closest('button')
  if (!target || busy) return
  const { action, track, level: choice } = target.dataset
  if (track !== undefined) {
    song = songs[Number(track)]
    select()
  }
  if (choice === 'hard' || choice === 'easy') {
    level = choice
    select()
  }
  switch (action) {
    case 'device': return cube.name ? ui.deviceMenu(cube.name) : void connect()
    case 'connect': return void connect()
    case 'disconnect':
      void cube.disconnect()
      ui.device('')
      return show('home')
    case 'mute':
      sound.mute(!sound.muted)
      return ui.soundButton(sound.muted)
    case 'settings': return ui.settings(offset, reduced, level, arrows[level])
    case 'arrows': return setArrows(!arrows[level])
    case 'close': return closeModal()
    case 'help': return ui.help()
    case 'home': return show('home')
    case 'grip': return show('grip')
    case 'sync': return ui.syncMenu()
    case 'reset-options': return ui.resetOptions()
    case 'refresh':
    case 'solved':
    case 'reset-gan': return void alignCube(action)
    case 'songs': return show('songs')
    case 'preview': return void play(true)
    case 'play': return void play()
    case 'pause': return pause()
    case 'resume': return void play(false, true)
  }
})

dialog.addEventListener('cancel', event => {
  event.preventDefault()
  if (!busy) closeModal()
})
dialog.addEventListener('click', event => {
  if (event.target === dialog && !busy && !session) closeModal()
})
dialog.addEventListener('input', event => {
  const target = event.target as HTMLInputElement
  if (target.id === 'offset') {
    offset = target.valueAsNumber
    write('#delay', offset + ' ms')
  } else if (target.id === 'motion') setMotion(target.checked)
  else if (target.id === 'arrows') setArrows(target.checked)
  else if (target.id === 'confirm-solved') ui.confirmSolved(target.checked)
})
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || dialog.open || busy) return
  if (session) pause()
  else if (panel !== 'home') show('home')
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('resize', () => stage.resize())

let previousFrame = -Infinity
let sampleStart = 0
let frames = 0
let conserve = false

// If rendering is taking too long, keep the note clock at full speed and
// spend fewer pixels and updates on decorative layers for the rest of the run.
function adaptQuality(time: number) {
  if (!sampleStart) sampleStart = time
  frames++
  if (time - sampleStart >= 2000) {
    if (frames < 80) conserve = true
    frames = 0
    sampleStart = time
  }
}

function frame(time: number) {
  requestAnimationFrame(frame)
  if (document.hidden) return
  let pulse = 0
  if (session && session.pausedAt === undefined) {
    adaptQuality(time)
    const { chart } = session
    // Sample the audio clock at the display tick, independent of JS
    // scheduling. An output timestamp correction must never scroll the
    // road backwards. Cube turns still use their own event timestamps.
    const clock = sound.clock(time)
    const position = Math.max(session.frameMs, clock.position)
    session.frameMs = position
    const beat = (position - chart.offsetMs) * chart.bpm / 60000
    pulse = (1 - (beat - Math.floor(beat))) ** 3
    update(session, position, position - clock.from)
  }
  stage.draw(time, reduced, pulse, conserve)
  if (time - previousFrame >= 1000 / 45) {
    if (panel === 'home') model.draw(hero, cube.name ? 'live' : 'demo', time, reduced)
    if (panel === 'grip') model.draw(live, 'grip', time, reduced)
    previousFrame = time
  }
}

ui.initialize()
ui.faceColors()
ui.device('')
setMotion(reduced)
show('home')
requestAnimationFrame(frame)
