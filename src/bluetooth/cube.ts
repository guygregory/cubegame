import type { GanCubeConnection, GanCubeEvent, MacAddressProvider } from 'gan-web-bluetooth'
import { isMove, solved, type CubeInput } from '../game/model.ts'
import type { Subscription } from 'rxjs'

type Orientation = Extract<GanCubeEvent, { type: 'GYRO' }>['quaternion']

export interface CubeEvents {
  faces(facelets: string): void
  gyro(orientation: Orientation): void
  turn(input: CubeInput, recovered: boolean, alreadyShown: boolean): void
  disconnected(): void
}

// Keep GAN's advertisement lookup when supported, with the sample's manual
// fallback for browsers that can connect but cannot read advertisements.
export const macAddress: MacAddressProvider = async (device, fallback) => {
  const canWatch = typeof device.watchAdvertisements === 'function'
  if (canWatch && !fallback) return null
  const value = window.prompt(canWatch
    ? 'Your browser could not read the cube address. Enter its Bluetooth MAC address (AA:BB:CC:DD:EE:FF).'
    : 'Your browser does not support the Web Bluetooth watchAdvertisements() API. In Chrome, you can enable this flag and relaunch the browser.\n\n' +
      'chrome://flags/#enable-experimental-web-platform-features\n\n' +
      'Or enter your cube’s MAC address manually (AA:BB:CC:DD:EE:FF).')
  if (!value) throw new DOMException('Pairing cancelled', 'AbortError')
  const hex = value.replace(/[:\s-]/g, '')
  if (!/^[\da-f]{12}$/i.test(hex)) throw new Error('Check the MAC address. It needs six pairs of hexadecimal digits.')
  return hex.match(/../g)!.join(':')
}

export class Cube {
  private events: CubeEvents
  private connection?: GanCubeConnection
  private subscription?: Subscription
  private pairing = false
  private pending?: {
    phase: 'read' | 'reset' | 'verify'
    resolve(): void
    reject(error: Error): void
  }
  name = ''

  constructor(events: CubeEvents) {
    this.events = events
  }

  async connect(open: () => Promise<GanCubeConnection>) {
    if (this.pairing || this.connection) return
    this.pairing = true
    try {
      const connection = await open()
      this.connection = connection
      // The GAN driver can deliver a snapshot before recovering the turns it
      // contains. Track display state separately from timed input for scoring.
      let stateSerial: number | undefined
      let moveSerial: number | undefined
      const distance = (serial: number) => stateSerial === undefined ? 1 : (serial - stateSerial) & 255
      this.subscription = connection.events$.subscribe(event => {
        if (connection !== this.connection) return
        if (event.type === 'DISCONNECT') {
          this.clear()
          if (!this.pairing) this.events.disconnected()
        } else if (event.type === 'MOVE' && isMove(event.move) && event.serial !== moveSerial) {
          moveSerial = event.serial
          const delta = distance(event.serial)
          const alreadyShown = delta === 0 || delta >= 128
          const recovered = event.localTimestamp === null
          if (alreadyShown && recovered) return
          if (!alreadyShown) stateSerial = event.serial
          this.events.turn({ move: event.move, timestampMs: event.localTimestamp ?? event.timestamp }, recovered, alreadyShown)
        } else if (event.type === 'FACELETS' && /^[URFDLB]{54}$/.test(event.facelets)) {
          // A reset may restart the counter. Only trust a new baseline after
          // the write finishes and the cube reports a solved state.
          const pending = this.pending
          if (pending?.phase === 'reset') return
          if (pending?.phase === 'verify') {
            if (event.facelets !== solved) {
              pending.reject(new Error('The cube still reports a scramble.'))
              return
            }
            moveSerial = event.serial
          } else if (distance(event.serial) >= 128) return
          stateSerial = event.serial
          moveSerial ??= event.serial
          this.events.faces(event.facelets)
          pending?.resolve()
        } else if (event.type === 'GYRO') {
          this.events.gyro(event.quaternion)
        }
      })
      // All three protocol drivers need a state packet to seed their serial number.
      await this.refresh()
      if (!this.connection) throw new Error('Connection lost. Please reconnect your cube.')
      this.name = connection.deviceName
    } catch (error) {
      await this.disconnect()
      throw error
    } finally {
      this.pairing = false
    }
  }

  refresh() {
    return this.requestState(false)
  }

  resetToSolved() {
    return this.requestState(true)
  }

  private async requestState(reset: boolean) {
    const connection = this.connection
    if (!connection || this.pending) throw new Error('Cannot read the cube right now.')
    let timer: ReturnType<typeof setTimeout> | undefined
    const ready = new Promise<void>((resolve, reject) => {
      this.pending = { phase: reset ? 'reset' : 'read', resolve, reject }
      timer = setTimeout(() => reject(new Error('No cube state received. Wake the cube, check its MAC address and try again.')), 9000)
    })
    const request = async () => {
      if (reset) {
        await connection.sendCubeCommand({ type: 'REQUEST_RESET' })
        if (this.connection !== connection || this.pending?.phase !== 'reset') return
        this.pending.phase = 'verify'
      }
      await connection.sendCubeCommand({ type: 'REQUEST_FACELETS' })
    }
    try {
      await Promise.all([ready, request()])
    } finally {
      clearTimeout(timer)
      this.pending = undefined
    }
  }

  private clear() {
    this.pending?.reject(new Error('The cube disconnected. Please try again.'))
    this.subscription?.unsubscribe()
    this.subscription = undefined
    this.connection = undefined
    this.name = ''
  }

  async disconnect() {
    const connection = this.connection
    this.clear()
    await connection?.disconnect().catch(() => {})
  }
}
