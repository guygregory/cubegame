import test from 'node:test'
import assert from 'node:assert/strict'
import { Subject } from 'rxjs'
import { Cube, macAddress } from '../src/bluetooth/cube.ts'
import { solved } from '../src/rendering/cube.ts'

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
