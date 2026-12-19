import { expect, test } from '@playwright/test'
import { songs, chartFor } from '../src/charts/songs.ts'
import { beatTime } from '../src/game/model.ts'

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
    await expect(page.getByRole('button', { name: 'Preview' })).toBeInViewport({ ratio: 1 })
  }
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

test('title mirrors the grip check, subsequent turns and disconnect', async ({ page }) => {
  // Fix the demo pose and canvas dimensions so we can compare rendered stickers.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dev)
  await page.addStyleTag({ content: '#hero, #live { width: 240px; height: 240px }' })
  const image = selector => page.locator(selector).evaluate(canvas => canvas.toDataURL())
  await page.waitForFunction(() => document.querySelector('#hero').width === 240)
  const demo = await image('#hero')
  await page.locator('#start').click()
  await page.waitForFunction(() => document.querySelector('#live').width === 240)
  const solved = await image('#live')
  await page.keyboard.press('r')
  await expect.poll(async () => await image('#live') !== solved).toBe(true)
  const turned = await image('#live')
  await page.locator('#grip-next').click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(async () => await image('#hero') === turned).toBe(true)
  await page.keyboard.press('Shift+r')
  await expect.poll(async () => await image('#hero') === solved).toBe(true)
  await page.keyboard.press('Delete')
  await expect.poll(async () => await image('#hero') === demo).toBe(true)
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
            window.emitCube({ type: 'GYRO', quaternion: { x: 0, y: 0, z: 0, w: 1 } })
          }
        }
      }
    `,
  }))
  await page.goto(dev)
  await page.locator('#start').click()
  await page.locator('#grip-next').click()
  await page.getByRole('button', { name: 'Back' }).click()
  const sample = () => page.locator('#hero').evaluate(canvas => {
    const color = (x, y) => {
      const [r, g, b] = canvas.getContext('2d').getImageData(canvas.width * x, canvas.height * y, 1, 1).data
      if (Math.min(r, g, b) > 150) return 'white'
      if (r > 180 && g > 160) return 'yellow'
      if (r > 160 && g < 100) return 'red'
      if (g > 160 && r < 100 && g > b) return 'green'
      return 'other'
    }
    // U, F and R centers plus the front-right edge after the initial R turn.
    return [color(.5, .234), color(.345, .598), color(.751, .555), color(.523, .645)]
  })
  const ready = ['white', 'green', 'red', 'yellow']
  const turnCube = angle => page.evaluate(a => window.emitCube({
    type: 'GYRO', quaternion: { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) },
  }), angle)
  await expect.poll(sample).toEqual(ready)
  await turnCube(-Math.PI / 2)
  await expect.poll(async () => (await sample())[1]).toBe('red')
  await page.locator('#start').click()
  await page.locator('#play').click()
  await page.locator('#pause').click()
  await turnCube(-Math.PI / 2)
  await page.getByRole('button', { name: 'Quit to tracks' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(sample).toEqual(ready)
})
