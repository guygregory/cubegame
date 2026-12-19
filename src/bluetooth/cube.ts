import type { GanCubeConnection, GanCubeEvent, MacAddressProvider } from 'gan-web-bluetooth'
import { isMove, type CubeInput } from '../game/model.ts'
import type { Subscription } from 'rxjs'

type Orientation = Extract<GanCubeEvent, { type: 'GYRO' }>['quaternion']

export interface CubeEvents {
  faces(facelets: string): void
  gyro(orientation: Orientation): void
  turn(input: CubeInput, recovered: boolean): void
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
  private lastSerial?: number
  name = ''

  constructor(events: CubeEvents) {
    this.events = events
  }

  async connect(open: () => Promise<GanCubeConnection>) {
    if (this.pairing || this.connection) return
    this.pairing = true
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const connection = await open()
      this.connection = connection
      this.lastSerial = undefined
      // All three protocol drivers need a state packet to seed their serial
      // number. A successful GATT connection alone doesn't establish readiness.
      const ready = new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('No cube state received. Wake the cube, check its MAC address and try again.')), 9000)
        this.subscription = connection.events$.subscribe(event => {
          if (connection !== this.connection) return
          if (event.type === 'DISCONNECT') {
            this.clear()
            if (this.pairing) reject(new Error('The cube disconnected while pairing. Please try again.'))
            else this.events.disconnected()
          } else if (event.type === 'MOVE' && isMove(event.move) && event.serial !== this.lastSerial) {
            this.lastSerial = event.serial
            this.events.turn({ move: event.move, timestampMs: event.localTimestamp ?? event.timestamp }, event.localTimestamp === null)
          } else if (event.type === 'FACELETS' && /^[URFDLB]{54}$/.test(event.facelets)) {
            this.events.faces(event.facelets)
            resolve()
          } else if (event.type === 'GYRO') {
            this.events.gyro(event.quaternion)
          }
        })
      })
      await Promise.all([ready, connection.sendCubeCommand({ type: 'REQUEST_FACELETS' })])
      if (!this.connection) throw new Error('Connection lost. Please reconnect your cube.')
      this.name = connection.deviceName
    } catch (error) {
      await this.disconnect()
      throw error
    } finally {
      clearTimeout(timer)
      this.pairing = false
    }
  }

  private clear() {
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
