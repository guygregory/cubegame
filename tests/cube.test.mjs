import test from 'node:test'
import assert from 'node:assert/strict'
import { Subject } from 'rxjs'
import { Cube, macAddress } from '../src/bluetooth/cube.ts'
import { solved, turnFacelets } from '../src/rendering/cube.ts'

function makeCube() {
  const calls = []
  const cube = new Cube({
    faces: state => calls.push(state),
    turn: (input, recovered) => calls.push([input, recovered]),
    gyro: pose => calls.push(pose),
    disconnected: () => calls.push('lost'),
  })
  return { calls, cube }
}

function device() {
  const events$ = new Subject()
  const commands = []
  return {
    deviceName: 'Test device', events$, commands,
    async sendCubeCommand(command) {
      commands.push(command)
      events$.next({ type: 'FACELETS', facelets: solved })
    },
    async disconnect() { events$.next({ type: 'DISCONNECT' }) },
  }
}

test('subscribes once, requests state, normalizes moves, distinguishes recovered moves and wraps serials', async () => {
  const { cube, calls } = makeCube()
  const mock = device()
  let opens = 0
  const open = async () => { opens++; return mock }
  await Promise.all([cube.connect(open), cube.connect(open)])
  assert.equal(opens, 1)
  assert.equal(cube.name, mock.deviceName)
  assert.deepEqual(mock.commands, [{ type: 'REQUEST_FACELETS' }])
  const event = { type: 'MOVE', move: 'R', localTimestamp: 14, timestamp: 15, serial: 255 }
  const quaternion = { x: 0, y: 0, z: 0, w: 1 }
  mock.events$.next(event)
  mock.events$.next(event)
  mock.events$.next({ ...event, serial: 0, move: "U'", localTimestamp: null })
  mock.events$.next({ ...event, serial: 1, move: 'R2' })
  mock.events$.next({ type: 'GYRO', quaternion })
  assert.deepEqual(calls, [solved, [{ move: 'R', timestampMs: 14 }, false], [{ move: "U'", timestampMs: 15 }, true], quaternion])
  await cube.disconnect()
  assert.equal(cube.name, '')
  assert.equal(mock.events$.observed, false)
  assert.equal(calls.includes('lost'), false)
})

test('a snapshot already includes moves recovered later, even across serial rollover', async () => {
  const { cube, calls } = makeCube()
  const mock = device()
  const snapshot = (serial, facelets) => mock.events$.next({ type: 'FACELETS', serial, facelets })
  mock.sendCubeCommand = async () => snapshot(254, solved)
  await cube.connect(async () => mock)
  const after = ['F', 'R'].reduce(turnFacelets, solved)
  snapshot(0, after)
  mock.events$.next({ type: 'MOVE', serial: 255, move: 'F', localTimestamp: null })
  mock.events$.next({ type: 'MOVE', serial: 0, move: 'R', localTimestamp: null })
  mock.events$.next({ type: 'MOVE', serial: 1, move: 'U', localTimestamp: 16 })
  snapshot(0, after)
  assert.deepEqual(calls, [solved, after, [{ move: 'U', timestampMs: 16 }, false]])
  await cube.disconnect()
})

test('a timed turn already shown by a snapshot is still scored exactly once', async () => {
  const turns = []
  const cube = new Cube({ faces() {}, turn: (...args) => turns.push(args) })
  const mock = device()
  await cube.connect(async () => mock)
  mock.events$.next({ type: 'FACELETS', serial: 12, facelets: solved })
  mock.events$.next({ type: 'FACELETS', serial: 13, facelets: turnFacelets(solved, 'U') })
  const move = { type: 'MOVE', serial: 13, move: 'U', localTimestamp: 77 }
  mock.events$.next(move)
  mock.events$.next(move)
  assert.deepEqual(turns, [[{ move: 'U', timestampMs: 77 }, false, true]])
  await cube.disconnect()
})

test('refresh waits for a new state, sends only reads and stops on disconnect', async () => {
  const { cube, calls } = makeCube()
  const mock = device()
  await cube.connect(async () => mock)
  mock.sendCubeCommand = async command => { mock.commands.push(command) }
  const pending = cube.refresh()
  await assert.rejects(cube.refresh(), /Cannot read/)
  mock.events$.next({ type: 'FACELETS', facelets: turnFacelets(solved, 'R'), serial: 100 })
  await pending
  assert.deepEqual(calls, [solved, turnFacelets(solved, 'R')])
  const disconnected = assert.rejects(cube.refresh(), /disconnected/)
  await mock.disconnect()
  await disconnected
  assert.deepEqual(mock.commands.map(c => c.type), Array(3).fill('REQUEST_FACELETS'))
})

test('GAN reset verifies a fresh solved snapshot and accepts a restarted counter', async () => {
  const { cube, calls } = makeCube()
  const mock = device()
  const before = turnFacelets(solved, 'F')
  const report = (serial, facelets) => mock.events$.next({ type: 'FACELETS', serial, facelets })
  mock.sendCubeCommand = async ({ type }) => {
    mock.commands.push(type)
    if (mock.commands.length === 1 || type === 'REQUEST_RESET') report(60, before)
    else report(0, solved)
  }
  await cube.connect(async () => mock)
  await cube.resetToSolved()
  assert.deepEqual(mock.commands, ['REQUEST_FACELETS', 'REQUEST_RESET', 'REQUEST_FACELETS'])
  mock.events$.next({ type: 'MOVE', serial: 1, move: 'R', localTimestamp: 32 })
  assert.deepEqual(calls, [before, solved, [{ move: 'R', timestampMs: 32 }, false]])
  await cube.disconnect()
})

test('a snapshot during reset cannot mask a failed readback, and there is no automatic retry', async () => {
  const { cube } = makeCube()
  const mock = device()
  await cube.connect(async () => mock)
  mock.sendCubeCommand = async ({ type }) => {
    mock.commands.push({ type })
    const facelets = type === 'REQUEST_RESET' ? solved : turnFacelets(solved, 'F')
    mock.events$.next({ type: 'FACELETS', serial: 12, facelets })
  }
  await assert.rejects(cube.resetToSolved(), /scramble/)
  await cube.refresh()
  assert.deepEqual(mock.commands.map(c => c.type), ['REQUEST_FACELETS', 'REQUEST_RESET', 'REQUEST_FACELETS', 'REQUEST_FACELETS'])
  await cube.disconnect()
})

test('disconnect during reset stops verification and leaves a new connection untouched', async () => {
  const { cube } = makeCube()
  const mock = device()
  await cube.connect(async () => mock)
  mock.sendCubeCommand = async ({ type }) => {
    mock.commands.push({ type })
    await mock.disconnect()
  }
  await assert.rejects(cube.resetToSolved(), /disconnected/)
  assert.deepEqual(mock.commands.map(c => c.type), ['REQUEST_FACELETS', 'REQUEST_RESET'])
  const next = device()
  await cube.connect(async () => next)
  assert.deepEqual(next.commands, [{ type: 'REQUEST_FACELETS' }])
  await cube.disconnect()
})

test('a dropped device can reconnect, and stale notifications cannot affect the new stream', async () => {
  const { cube, calls } = makeCube()
  const first = device(), next = device()
  await cube.connect(async () => first)
  await first.disconnect()
  assert.equal(cube.name, '')
  await cube.connect(async () => next)
  const event = { type: 'MOVE', move: 'F', localTimestamp: 30, serial: 0 }
  first.events$.next(event)
  next.events$.next(event)
  assert.deepEqual(calls, [solved, 'lost', solved, [{ move: 'F', timestampMs: 30 }, false]])
  await cube.disconnect()
})

test('a failed initialization cleans up, then permits a fresh pairing', async () => {
  const { cube } = makeCube()
  const mock = device()
  mock.sendCubeCommand = async () => { throw new Error('Not connected') }
  await assert.rejects(cube.connect(async () => mock), /Not connected/)
  assert.equal(mock.events$.observed, false)
  assert.equal(cube.name, '')
  const another = device()
  another.sendCubeCommand = async () => another.disconnect()
  await assert.rejects(cube.connect(async () => another), /disconnected/)
  await cube.connect(async () => device())
  assert.ok(cube.name)
  await cube.disconnect()
})

test('MAC lookup prefers advertisements, supports manual entry, and fails cleanly on cancellation', async () => {
  assert.equal(await macAddress({ watchAdvertisements() {} }), null)
  try {
    const prompts = []
    globalThis.window = { prompt: message => {
      prompts.push(message)
      return 'AA-BB-CC-00-01-02'
    } }
    assert.equal(await macAddress({}), 'AA:BB:CC:00:01:02')
    assert.match(prompts[0], /watchAdvertisements\(\)/)
    assert.ok(prompts[0].includes('chrome://flags/#enable-experimental-web-platform-features'))
    assert.match(prompts[0], /MAC address manually/)
    assert.equal(await macAddress({ watchAdvertisements() {} }, true), 'AA:BB:CC:00:01:02')
    assert.doesNotMatch(prompts[1], /chrome:\/\/flags/)
    globalThis.window.prompt = () => 'wrong'
    await assert.rejects(macAddress({}), /MAC address/)
    globalThis.window.prompt = () => null
    await assert.rejects(macAddress({}), { name: 'AbortError' })
  } finally {
    delete globalThis.window
  }
})
