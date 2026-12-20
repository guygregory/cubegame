import { expect, test } from '@playwright/test'
import { songs, chartFor } from '../src/charts/songs.ts'
import { beatTime } from '../src/game/model.ts'
import { Plane, strike } from '../src/rendering/plane.ts'

const dev = 'http://127.0.0.1:5175/?sim'

test('the Pages build requires Bluetooth even with the development flag', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: undefined }))
  await page.goto('./?sim')
  await page.getByRole('button', { name: 'Connect Cube' }).click()
  await expect(page.getByRole('dialog')).toContainText('Bluetooth unavailable')
  await page.getByRole('button', { name: 'Browse tracks' }).click()
  await expect(page.locator('#play')).toHaveText('Connect Cube')
  await page.locator('#play').click()
  await expect(page.locator('#grip')).toBeHidden()
  await expect(page.getByRole('dialog')).toContainText('Web Bluetooth')
})

test('the custom domain root loads the styled game and all three MP3 previews', async ({ page }) => {
  const errors = []
  const downloads = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    if (path.startsWith('/cubegame/') || !response.ok()) errors.push(path)
    if (path.endsWith('.mp3')) downloads.push(path)
  })
  await page.goto('./')
  await expect(page.locator('#home')).toHaveCSS('display', 'flex')
  await page.getByRole('button', { name: 'Tracks' }).click()
  await page.getByRole('button', { name: 'Hard' }).click()
  for (const [i, song] of songs.entries()) {
    await page.locator('.cover').nth(i).click()
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(page.locator('#song')).toHaveText(song.title)
    await expect(page.locator('#preview-tag')).toBeVisible()
    await expect.poll(() => page.locator('#progress').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(10)
    await page.getByRole('button', { name: 'Close preview' }).click()
  }
  expect(new Set(downloads).size).toBe(3)
  expect(errors).toEqual([])
})

test('a missing track has a recoverable error and can be retried', async ({ page }) => {
  await page.route('**/*.mp3', route => route.fulfill({ status: 404 }), { times: 1 })
  await page.goto('./')
  await page.getByRole('button', { name: 'How to play' }).click()
  await page.getByRole('button', { name: 'Watch preview' }).click()
  await expect(page.getByRole('dialog')).toContainText('Track unavailable')
  await page.getByRole('button', { name: 'Browse tracks' }).click()
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.locator('#preview-tag')).toBeVisible()
})

test('controls remain in view on portrait and landscape phones', async ({ page }) => {
  for (const [width, height] of [[320, 568], [360, 740], [812, 375], [568, 320], [1366, 768]]) {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    await expect(page.locator('#start')).toBeInViewport({ ratio: 1 })
    await page.getByRole('button', { name: 'Tracks' }).click()
    await expect(page.locator('#play')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('switch', { name: 'Arrows' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Preview' })).toBeInViewport({ ratio: 1 })
  }
})

test('arrows default to Easy only and remember each difficulty separately', async ({ page }) => {
  await page.goto('./')
  const toggle = page.getByRole('switch', { name: 'Arrows' })
  await page.getByRole('button', { name: 'Tracks' }).click()
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: 'Hard' }).click()
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await page.getByRole('button', { name: 'Easy' }).click()
  await expect(toggle).toBeChecked()
  await toggle.press('Space')
  await expect(toggle).not.toBeChecked()
  await page.reload()
  await page.getByRole('button', { name: 'Tracks' }).click()
  await expect(toggle).not.toBeChecked()
  await page.getByRole('button', { name: 'Hard' }).click()
  await expect(toggle).toBeChecked()
})

test('when browser storage is blocked the switch still works during play', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage denied') } })
  })
  await pair(page)
  const width = 1024, height = 768
  await page.setViewportSize({ width, height })
  const p = new Plane(width, height)
  const toggle = page.getByRole('switch', { name: 'Arrows' })
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await page.locator('#play').click()
  await expect(page.locator('#playfield')).toBeVisible()

  // Inspect the ink on the right of the very same red R at the strike
  // line. The prime and the letter are outside this sample.
  const chart = chartFor(songs[0], 'easy')
  const first = beatTime(chart, chart.notes[0].beat)
  const ink = () => page.locator('#highway').evaluate((canvas, { x, y, side }) => {
    const ratio = canvas.width / canvas.clientWidth
    const pixels = canvas.getContext('2d').getImageData(x * ratio, y * ratio, side * ratio, side * ratio).data
    let dark = 0, red = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 200) continue
      if (pixels[i] < 64) dark++
      if (pixels[i] > 180) red++
    }
    return { red, dark }
  }, { x: p.cx + p.tile * .48, y: height * strike - p.tile * .16, side: p.tile * .32 })
  await seek(page, first)
  await expect.poll(async () => (await ink()).red).toBeGreaterThan(200)
  expect((await ink()).dark).toBe(0)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('checkbox', { name: /Turn arrows/ }).check()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await seek(page, first)
  await expect.poll(async () => (await ink()).dark).toBeGreaterThan(60)
  // The frozen frame is also the exact end of the resume count-in.
  // Let playback cross that boundary before dispatching the key event.
  await seek(page, first + 30)
  await page.keyboard.press('r')
  await expect(page.locator('#points')).toHaveText('001,000')
})

// Use the browser's MP3 decoder and normal scheduling. Override only its
// reported output timestamp so these interaction tests can step through a song.
async function pair(page) {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (at, from, end) {
      window.transport = { at, from, end }
      window.position = from * 1000 - 400
      return start.apply(this, arguments)
    }
    AudioContext.prototype.getOutputTimestamp = function () {
      const { at, from } = window.transport
      return { contextTime: at + window.position / 1000 - from, performanceTime: performance.now() }
    }
  })
  await page.goto(dev)
  await page.locator('#start').click()
  await expect(page.locator('#grip')).toBeVisible()
  await page.keyboard.press('f')
  await expect(page.locator('#grip-message')).toContainText('Saw F')
  await page.keyboard.press('r')
  await page.keyboard.press('Shift+r')
  await expect(page.locator('#grip-message')).toContainText('Good grip')
  await page.locator('#grip-next').click()
}

const seek = (page, time) => page.evaluate(ms => { window.position = ms }, time)

test.describe('projected highway', () => {
  // The sky and moving canvas use different backing resolutions here.
  test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' })

  test('the rendered key fits the target at the beat after rotation and clock corrections', async ({ page }) => {
    await pair(page)
    await page.locator('#play').click()
    await expect(page.locator('#playfield')).toBeVisible()
    const chart = chartFor(songs[0], 'easy')
    const first = beatTime(chart, chart.notes[0].beat)
    await seek(page, first)
    const progress = () => page.locator('#progress').evaluate(el => el.style.transform)
    await expect.poll(progress).not.toBe('scaleX(0)')
    for (const [width, height] of [[1031, 753], [393, 851]]) {
      await page.setViewportSize({ width, height })
      const p = new Plane(width, height)
      await expect.poll(() => page.locator('#sky').evaluate(el => el.width)).toBe(Math.round(width * 1.6))
      await expect.poll(() => page.locator('#highway').evaluate(el => el.width)).toBe(Math.round(width * 1.75))
      // Sample both straight sections of the curved trapezoids. The
      // moving key is opaque. Its fixed surround has a bright white rim.
      for (const z of [1.05, .95]) {
        const [rim, key] = await page.evaluate(({ y, extent }) => ['sky', 'highway'].map(id => {
          const canvas = document.getElementById(id)
          const ratio = canvas.width / canvas.clientWidth
          const row = canvas.getContext('2d').getImageData(0, y * canvas.height / canvas.clientHeight, canvas.width, 1).data
          const edge = []
          for (let i = 0; i < canvas.width; i++) {
            const x = (i + .5) / ratio - canvas.clientWidth / 2
            if (Math.abs(x) > extent) continue
            const [r, g, b, a] = row.subarray(i * 4, i * 4 + 4)
            if (id === 'sky' ? Math.min(r, g, b) > 220 : a > 220) edge.push(x)
          }
          return [edge[0], edge.at(-1)]
        }), { y: p.y(z), extent: p.targetHalfWidth * 1.2 })
        for (const [i, side] of [-1, 1].entries()) {
          expect(Math.abs(rim[i] - side * p.targetHalfWidth / z)).toBeLessThan(4)
          expect(Math.abs(key[i] - side * p.tile / z)).toBeLessThan(2)
          expect(Math.abs(key[i])).toBeLessThan(Math.abs(rim[i]))
        }
      }
    }
    const before = await progress()
    await seek(page, first - 40)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await progress()).toBe(before)
    await seek(page, first + 60)
    await expect.poll(progress).not.toBe(before)
  })
})

test('turns, pause, disconnect and reconnect preserve a single round', async ({ page }) => {
  await pair(page)
  await page.locator('#play').click()
  await expect(page.locator('#playfield')).toBeVisible()
  await page.keyboard.press('u')
  await expect(page.locator('#judgement')).toBeEmpty()
  await seek(page, 1800)
  await page.keyboard.press('r')
  await expect(page.locator('#points')).toHaveText('001,000')
  await page.keyboard.press('Delete')
  await expect(page.getByRole('dialog')).toContainText('Cube disconnected')
  await page.getByRole('button', { name: 'Reconnect' }).click()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await page.evaluate(() => window.transport.from)).toBeCloseTo(1.8, 2)
  await seek(page, 3580)
  await page.keyboard.press('u')
  await expect(page.locator('#points')).toHaveText('002,000')
  await expect(page.locator('#combo')).toHaveText('2')
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('#motion').check()
  await page.locator('#offset').fill('90')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await seek(page, 5490)
  await page.keyboard.press('Shift+r')
  await expect(page.locator('#points')).toHaveText('003,000')
  await seek(page, 146300)
  await expect(page.locator('#result-score')).toHaveText('003,000')
  await expect(page.locator('#grade')).toHaveText('D')
  await page.getByRole('button', { name: 'Play again' }).click()
  await expect(page.locator('#points')).toHaveText('000,000')
})

test('Success counts every hit equally and results keep separate timing buckets', async ({ page }) => {
  await pair(page)
  await page.locator('#play').click()
  await expect(page.locator('.success')).toBeVisible()
  await expect(page.locator('.success span')).toHaveText('Success')
  await expect(page.locator('#percent')).toHaveText('—')
  const chart = chartFor(songs[0], 'easy')
  for (const [i, delay] of [0, 140, 230].entries()) {
    const { move, beat } = chart.notes[i]
    await seek(page, beatTime(chart, beat) + delay)
    await page.keyboard.press((move.length === 2 ? 'Shift+' : '') + move[0].toLowerCase())
  }
  await expect(page.locator('#percent')).toHaveText('100.0%')
  await seek(page, beatTime(chart, chart.notes[3].beat) + 350)
  await expect(page.locator('#percent')).toHaveText('75.0%')
  await seek(page, songs[0].endMs + 1)
  await expect(page.locator('#result-score')).toHaveText('002,150')
  await expect(page.locator('#result-stats > div').first()).toHaveText(`${(300 / chart.notes.length).toFixed(1)}%Success`)
  await expect(page.locator('.breakdown span')).toHaveText(['perfect1', 'great1', 'good1', `miss${chart.notes.length - 3}`])
})

test('Hard chart ends in a full combo when every move is received on time', async ({ page }) => {
  await pair(page)
  await page.locator('[data-track="2"]').click()
  await page.locator('[data-level="hard"]').click()
  await page.locator('#play').click()
  await expect(page.locator('#playfield')).toBeVisible()
  const chart = chartFor(songs[2], 'hard')
  const events = chart.notes.map(note => ({ ...note, time: beatTime(chart, note.beat) }))
  await page.evaluate(events => {
    for (const { move, time } of events) {
      window.position = time
      document.dispatchEvent(new KeyboardEvent('keydown', { key: move[0], shiftKey: move.length === 2 }))
    }
  }, events)
  await expect(page.locator('#combo')).toHaveText(String(events.length))
  await seek(page, songs[2].endMs + 1)
  await expect(page.locator('#result-heading')).toHaveText('Full combo!')
  await expect(page.locator('#grade')).toHaveText('S')
  await expect(page.locator('#result-stats')).toContainText('100.0%')
})

test('hiding the tab freezes a run, including a second pause during the count-in', async ({ page }) => {
  await pair(page)
  await page.locator('#play').click()
  await expect(page.locator('#playfield')).toBeVisible()
  await seek(page, 3000)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('dialog')).toContainText('Paused')
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.keyboard.press('u')
  await expect(page.locator('#points')).toHaveText('000,000')
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await page.evaluate(() => window.transport.from)).toBeCloseTo(3, 2)
  await seek(page, 3580)
  await page.keyboard.press('u')
  await expect(page.locator('#points')).toHaveText('001,000')
})

test('cancelled Bluetooth pairing leaves the title screen ready to try again', async ({ page }) => {
  await page.addInitScript(() => {
    window.pairingAttempts = 0
    Object.defineProperty(navigator, 'bluetooth', { value: {
      async requestDevice(options) {
        if (options.filters.some(filter => filter.namePrefix === 'GAN')) window.pairingAttempts++
        throw new DOMException('Cancelled', 'NotFoundError')
      },
    } })
  })
  await page.goto('./')
  for (let attempts = 1; attempts <= 2; attempts++) {
    await page.locator('#start').click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.locator('#connection')).toHaveText('Not connected')
    expect(await page.evaluate(() => window.pairingAttempts)).toBe(attempts)
  }
})

function sampleCube(page) {
  return page.locator('#hero:visible, #live:visible').evaluate(canvas => {
    const color = (x, y) => {
      const [r, g, b] = canvas.getContext('2d').getImageData(canvas.width * x, canvas.height * y, 1, 1).data
      if (Math.min(r, g, b) > 150) return 'white'
      if (r > 180 && g > 160) return 'yellow'
      if (r > 160 && g < 100) return 'red'
      if (g > 160 && r < 100 && g > b) return 'green'
      return 'other'
    }
    // Grip check shows the white top and all three front columns.
    if (canvas.id === 'live') return [color(.5, .25), color(.5, .6), color(.29, .6), color(.71, .6)]
    // The title also shows the right face.
    return [color(.5, .234), color(.345, .598), color(.751, .555), color(.523, .645)]
  })
}

test('title mirrors grip check stickers from its own angle and resets on disconnect', async ({ page }) => {
  // Fix the demo pose and sample the front-right sticker in each view.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dev)
  await page.addStyleTag({ content: '#hero, #live { width: 240px; height: 240px }' })
  const image = selector => page.locator(selector).evaluate(canvas => canvas.toDataURL())
  await page.waitForFunction(() => document.querySelector('#hero').width === 240)
  const demo = await image('#hero')
  await page.locator('#start').click()
  await page.waitForFunction(() => document.querySelector('#live').width === 240)
  const sample = () => sampleCube(page)
  await expect.poll(sample).toEqual(['white', 'green', 'green', 'green'])
  await page.keyboard.press('r')
  await expect.poll(sample).toEqual(['white', 'green', 'green', 'yellow'])
  await page.locator('#grip-next').click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(sample).toEqual(['white', 'green', 'red', 'yellow'])
  await page.keyboard.press('Shift+r')
  await expect.poll(sample).toEqual(['white', 'green', 'red', 'green'])
  await page.keyboard.press('Delete')
  await expect.poll(async () => await image('#hero') === demo).toBe(true)
})

test('grip check can reread a scramble or set a connection-only solved reference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dev)
  await page.locator('#start').click()
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#live')
    return canvas.width === canvas.clientWidth * devicePixelRatio && document.fonts.status === 'loaded'
  })
  const image = () => page.locator('#live').evaluate(canvas => canvas.toDataURL())
  const solved = await image()
  await page.keyboard.press('f')
  await expect.poll(async () => await image() !== solved).toBe(true)
  const turned = await image()
  const sync = async name => {
    await page.getByRole('button', { name: 'Cube out of sync?' }).click()
    await page.getByRole('button', { name }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await sync('Recenter & read cube')
  expect(await image() === turned).toBe(true)
  await sync('My cube is solved')
  await expect.poll(async () => await image() === solved).toBe(true)
  await page.keyboard.press('f')
  await expect.poll(async () => await image() === turned).toBe(true)
  await page.keyboard.press('Shift+f')
  await sync('Recenter & read cube')
  await expect.poll(async () => await image() === turned).toBe(true)
  for (const [width, height] of [[320, 568], [568, 320], [1024, 650]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('[data-action="sync"]')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#grip-next')).toBeInViewport({ ratio: 1 })
  }
})

test('only a confirmed advanced reset changes the simulated cube, and a turn clears consent', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dev)
  await page.locator('#start').click()
  const button = name => page.getByRole('button', { name, exact: true })
  const reset = button('Reset GAN cube')
  const confirmation = page.getByRole('checkbox', { name: 'All six faces of my cube are solved' })
  const image = () => page.locator('#live').evaluate(canvas => canvas.toDataURL())
  await page.waitForFunction(() => document.querySelector('#live').width === document.querySelector('#live').clientWidth)
  const solved = await image()
  await page.keyboard.press('u')
  await expect.poll(async () => await image() !== solved).toBe(true)
  await button('Cube out of sync?').click()
  await expect(reset).toHaveCount(0)
  await button('Advanced · GAN reset').click()
  await expect(reset).toBeDisabled()
  await confirmation.check()
  await expect(reset).toBeEnabled()
  await page.keyboard.press('f')
  await expect(confirmation).not.toBeChecked()
  await expect(reset).toBeDisabled()
  await confirmation.check()
  await button('Cancel').click()
  await button('Recenter & read cube').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await image() === solved).toBe(false)
  await button('Cube out of sync?').click()
  await button('Advanced · GAN reset').click()
  await expect(reset).toBeDisabled()
  await confirmation.check()
  await reset.click()
  await expect(page.locator('#grip-message')).toContainText('GAN cube reports solved')
  await expect.poll(async () => await image() === solved).toBe(true)
  await button('Cube out of sync?').click()
  await button('Recenter & read cube').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await image() === solved).toBe(true)
  await page.keyboard.press('r')
  await page.keyboard.press('Shift+r')
  await expect(page.locator('#grip-message')).toContainText('Good grip')
})

test('ready grip sets the gyro reference without changing stickers', async ({ page }) => {
  // Supply sensor samples as well as a non-solved state at pairing.
  await page.route('**/src/bluetooth/simulator.ts*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export async function simulator() {
        return {
          deviceName: 'Gyro cube',
          events$: { subscribe(listener) { window.emitCube = listener; return { unsubscribe() {} } } },
          async sendCubeCommand() {
            window.emitCube({ type: 'FACELETS', facelets: 'UUFUUFUUFRRRRRRRRRFFDFFDFFDDDBDDBDDBLLLLLLLLLUBBUBBUBB' })
            if (!window.paired) window.emitCube({ type: 'GYRO', quaternion: { x: 0, y: 0, z: 0, w: 1 } })
            window.paired = true
          }
        }
      }
    `,
  }))
  await page.goto(dev)
  await page.locator('#start').click()
  const sample = () => sampleCube(page)
  const ready = ['white', 'green', 'green', 'yellow']
  const title = ['white', 'green', 'red', 'yellow']
  const turnCube = angle => page.evaluate(a => window.emitCube({
    type: 'GYRO', quaternion: { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) },
  }), angle)
  await expect.poll(sample).toEqual(ready)
  await turnCube(-Math.PI / 2)
  await expect.poll(async () => (await sample())[1]).toBe('red')
  await page.locator('[data-action="sync"]').click()
  await page.getByRole('button', { name: 'Recenter & read cube' }).click()
  await expect.poll(sample).toEqual(ready)
  await page.locator('#grip-next').click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(sample).toEqual(title)
  await turnCube(-Math.PI)
  await expect.poll(async () => (await sample())[1]).toBe('red')
  await page.locator('#start').click()
  await page.locator('#play').click()
  await page.locator('#pause').click()
  await turnCube(-Math.PI)
  await page.getByRole('button', { name: 'Quit to tracks' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(sample).toEqual(title)
})
