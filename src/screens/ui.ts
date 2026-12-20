import { icon } from './icons.ts'
import shuffle from './shuffle.svg'
import twist from './twist.svg'
import rhythm from './rhythm.svg'
import { songs, type Song } from '../charts/songs.ts'
import { grade, type Feedback, type Round } from '../game/round.ts'
import { colors, inverse, notation, type Difficulty, type Face, type Move } from '../game/model.ts'
import { cueIcon } from '../rendering/cues.ts'

export function el<T extends HTMLElement = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector)!
}

export function write(selector: string, text: string) {
  const node = el(selector)
  if (node.textContent !== text) node.textContent = text
}

const dialog = el<HTMLDialogElement>('dialog')
const modal = el('#modal')
const covers = [shuffle, twist, rhythm]
export const panels = ['home', 'grip', 'songs', 'playfield', 'results'] as const
export type Panel = typeof panels[number]
let toastTimer: number

export function initialize() {
  document.querySelectorAll<HTMLElement>('[data-cue]').forEach(node => {
    node.insertAdjacentHTML('beforeend', cueIcon(node.dataset.cue as Move))
  })
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node => {
    node.innerHTML = icon(node.dataset.icon!)
  })
  el('#covers').innerHTML = songs.map((song, i) => `
    <button class="cover" data-track="${i}" aria-pressed="false">
      <img src="${covers[i]}" alt="" />
      <span class="selected">${icon('check')}</span>
      <span class="song-info">
        <strong>${song.title}</strong>
        <small>${song.bpm} BPM <span>·</span> 2:30</small>
      </span>
    </button>
  `).join('')
}

export function show(panel: Panel) {
  close()
  el('#toast').hidden = true
  document.body.dataset.screen = panel
  for (const name of panels) el('#' + name).hidden = name !== panel
  el('header').hidden = panel === 'playfield'
  el('#' + panel).scrollTop = 0
}

export function toast(message: string) {
  clearTimeout(toastTimer)
  write('#toast', message)
  el('#toast').hidden = false
  toastTimer = window.setTimeout(() => { el('#toast').hidden = true }, 4200)
}

export function device(name: string) {
  document.body.classList.toggle('connected', !!name)
  write('#connection span', name || 'Not connected')
  el('#start').innerHTML = name ? icon('tracks') + 'Select track' : icon('bluetooth') + 'Connect Cube'
  el('#play').innerHTML = name ? icon('play') + 'Play' : icon('bluetooth') + 'Connect Cube'
  el('#again').innerHTML = name ? icon('replay') + 'Play again' : icon('bluetooth') + 'Connect Cube'
}

export function arrowSwitch(enabled: boolean) {
  el('[data-action="arrows"]').setAttribute('aria-checked', String(enabled))
}

export function selection(song: Song, level: Difficulty, count: number, arrows: boolean) {
  arrowSwitch(arrows)
  document.querySelectorAll<HTMLElement>('[data-track]').forEach((card, i) => {
    card.setAttribute('aria-pressed', String(songs[i] === song))
  })
  document.querySelectorAll<HTMLElement>('[data-level]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.level === level))
  })
  write('#level-details', `${count} turns  ·  ${level === 'easy' ? 'R, U and F faces' : 'All six faces'}`)
}

export function grip(step: number, last?: Move) {
  el('#grip-steps > :first-child').classList.toggle('done', step >= 1)
  el('#grip-steps > :last-child').classList.toggle('done', step === 2)
  const message = [
    'Turn the right face clockwise as you look at it.',
    'Now turn the right face back.',
    'Good grip! You’re ready to play.',
  ][step]
  write('#grip-message', (last && step !== 2 ? `Saw ${notation(last)}. ` : '') + message)
  write('#grip-next', step === 2 ? 'Select track' : 'Skip check')
}

export function soundButton(muted: boolean) {
  const button = el('[data-action="mute"]')
  button.innerHTML = icon(muted ? 'muted' : 'sound')
  button.setAttribute('aria-label', muted ? 'Enable sound' : 'Mute sound')
}

export function close() {
  dialog.close()
  modal.replaceChildren()
}

function open(title: string, content: string, closable = true) {
  modal.innerHTML = `${closable ? `<button class="close square" aria-label="Close" data-action="close">${icon('close')}</button>` : ''}
    <h2 id="modal-title">${title}</h2>${content}`
  if (!dialog.open) dialog.showModal()
}

export function help() {
  const faces: [Face, string][] = [
    ['R', 'Right'], ['U', 'Up'], ['F', 'Front'], ['L', 'Left'], ['D', 'Down'], ['B', 'Back'],
  ]
  open('How to play', `
    <div class="guide">
      <p>Keep <strong>white up</strong> and <strong>green toward you</strong>. Any scramble works.</p>
      <p>At the line, turn the indicated face ¼ turn clockwise as you look at it. A <strong>prime (′)</strong> means counterclockwise.</p>
      <div class="move-key">${faces.map(([face, name]) => `
        <div><strong>${name}</strong><div class="example" style="--face: var(--${face})">
          ${[face, inverse(face)].map(move => `<b>${notation(move)}${cueIcon(move)}</b>`).join('')}
        </div></div>`).join('')}
      </div>
      <p><strong>Arrows</strong> show the view from the front. R lifts the right column. U slides the top row left. B shows the back layer as seen through the cube.</p>
      <p><strong>Missed one?</strong> Aim for the next tile.</p>
    </div>
    <button class="primary" data-action="preview">${icon('play')}Watch preview</button>`)
}

export function settings(offset: number, reduced: boolean, level: Difficulty, arrows: boolean) {
  open('Settings', `
    <div class="settings">
      <label for="offset">Input delay <output id="delay">${offset} ms</output></label>
      <input id="offset" type="range" min="-200" max="300" step="5" value="${offset}">
      <p>If turns on the beat register late, increase this value. If they register early, decrease it.</p>
      <label for="arrows">Turn arrows · ${level === 'easy' ? 'Easy' : 'Hard'} <input type="checkbox" id="arrows" ${arrows ? 'checked' : ''}></label>
      <p>Each difficulty has its own setting. Change it here or when you select a track.</p>
      <label for="motion">Reduce motion <input type="checkbox" id="motion" ${reduced ? 'checked' : ''}></label>
      <p>Limits background animation, flashes and particles.</p>
    </div>
    <button class="primary" data-action="close">Done</button>`)
}

export function syncMenu() {
  open('Align cube', `
    <p>Hold <strong>white up</strong> and <strong>green toward you</strong>. Keep the cube still while CubeGame reads its stored sticker pattern.</p>
    <button class="primary" data-action="refresh">Recenter &amp; read cube</button>
    <p>If your cube is <strong>fully solved</strong> but looks scrambled here, correct the display for this connection only. The cube’s memory stays unchanged.</p>
    <button class="text-btn" data-action="solved">${icon('cube')}My cube is solved</button>
    <button class="text-btn" data-action="reset-options">Advanced · GAN reset ${icon('next')}</button>`)
}

export function resetOptions() {
  open('Reset GAN cube?', `
    <p>This overwrites the sticker pattern stored on your GAN cube. <strong>Other apps will see the new state too.</strong></p>
    <p>Solve all six faces first. Hold white up and green toward you, then keep the cube still.</p>
    <label class="confirm-solved"><input type="checkbox" id="confirm-solved">All six faces of my cube are solved</label>
    <button class="primary" data-action="reset-gan" disabled>Reset GAN cube</button>
    <button class="text-btn" data-action="sync">Cancel</button>`)
  el('#confirm-solved').focus()
}

export function confirmSolved(checked: boolean) {
  const checkbox = dialog.querySelector<HTMLInputElement>('#confirm-solved')
  if (!checkbox) return
  checkbox.checked = checked
  el<HTMLButtonElement>('[data-action="reset-gan"]').disabled = !checked
}

export function deviceMenu(name: string) {
  open('Your cube', `<p id="device-name"></p>
    <button class="primary" data-action="grip">Grip check</button>
    <button class="text-btn" data-action="disconnect">Disconnect</button>`)
  write('#device-name', name)
}

export function busy(title: string, text: string) {
  open(title, `<div class="loader"></div><p id="busy-text"></p>`, false)
  write('#busy-text', text)
}

export function problem(title: string, message: string, paused: boolean) {
  open(title, `<p id="error-message"></p>
    <button class="primary" data-action="close">${paused ? 'Back to pause' : 'Got it'}</button>
    ${paused ? '' : '<button class="text-btn" data-action="songs">Browse tracks</button>'}`, !paused)
  write('#error-message', message)
}

export function paused(connected: boolean) {
  open(connected ? 'Paused' : 'Cube disconnected', `
    <p>${connected ? 'Your score and position are saved for this run.' : 'Reconnect your cube to continue from this beat.'}</p>
    <button class="primary" data-action="resume">${connected ? icon('play') + 'Resume' : icon('bluetooth') + 'Reconnect'}</button>
    <div class="pause-actions">
      <button class="text-btn" data-action="settings">${icon('settings')}Settings</button>
      <button class="text-btn" data-action="songs">${icon('tracks')}Quit to tracks</button>
    </div>`, false)
}

export function prepareHud(song: Song, level: Difficulty, preview: boolean, deviceName: string) {
  write('#song', song.title)
  write('#level', level)
  write('#live-status span', preview ? 'Track preview' : deviceName)
  el('#preview-tag').hidden = !preview
  el('#points').hidden = preview
  el('.accuracy').hidden = preview
  el('.combo').hidden = preview
  const pause = el('#pause')
  pause.innerHTML = icon(preview ? 'close' : 'pause')
  pause.setAttribute('aria-label', preview ? 'Close preview' : 'Pause')
  write('#judgement', '')
  write('#countdown', '')
}

const scoreText = (round: Round) => round.score.toLocaleString('en-US', { minimumIntegerDigits: 6 })

export function stats(round: Round) {
  write('#points', scoreText(round))
  write('#percent', round.index ? `${round.accuracy.toFixed(1)}%` : '—')
  write('#combo', String(round.combo))
  write('#multiplier', round.multiplier === 1 ? '' : `×${round.multiplier}`)
}

export function feedback(event: Feedback, reduced: boolean, combo: number) {
  if (!reduced && combo) {
    const milestone = combo === 10 || combo % 25 === 0
    el('#combo').animate([
      { scale: milestone ? '1.28' : '1.12', filter: 'brightness(1.65)' },
      { scale: '1', filter: 'brightness(1)' },
    ], { duration: milestone ? 400 : 170, easing: 'ease-out' })
  }
  const node = el('#judgement')
  const text = event.judgement === 'wrong' ? `Saw ${notation(event.move)}` : event.judgement
  const timing = event.judgement === 'great' || event.judgement === 'good' ? (event.delta > 0 ? 'Late' : 'Early') : ''
  node.innerHTML = `${text}<small>${timing}</small>`
  node.dataset.result = event.judgement
  node.getAnimations().forEach(animation => animation.cancel())
  node.animate([
    { opacity: 1, scale: reduced ? '1' : '1.22' },
    { opacity: 1, scale: '1', offset: 0.26 },
    { opacity: 1, offset: 0.72 },
    { opacity: 0 },
  ], { duration: 460, fill: 'forwards' })
}

export function results(song: Song, difficulty: Difficulty, round: Round) {
  write('#result-track', `${song.title} · ${difficulty}`)
  write('#result-heading', round.fullCombo ? 'Full combo!' : 'Track complete')
  write('#grade', grade(round.accuracy))
  write('#result-score', scoreText(round))
  el('#result-stats').innerHTML = `
    <div><b>${round.accuracy.toFixed(1)}%</b>Accuracy</div>
    <div><b>${round.longest}</b>Best combo</div>
    <div class="breakdown">${Object.entries(round.counts).map(([name, value]) =>
      `<span data-result="${name}">${name}<b>${value}</b></span>`).join('')}</div>`
}

export function faceColors() {
  for (const [face, color] of Object.entries(colors)) {
    document.documentElement.style.setProperty('--' + face, color)
  }
}
