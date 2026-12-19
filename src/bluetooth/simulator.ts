// Imported only by the Vite development build when ?sim is set.
import { Subject } from 'rxjs'
import type { GanCubeConnection, GanCubeEvent } from 'gan-web-bluetooth'
import { faces, isMove } from '../game/model.ts'
import { solved, turnFacelets } from '../rendering/cube.ts'

export async function simulator(): Promise<GanCubeConnection> {
  const events$ = new Subject<GanCubeEvent>()
  let serial = 0
  let facelets = solved
  const disconnect = async () => {
    document.removeEventListener('keydown', onKey)
    events$.next({ type: 'DISCONNECT', timestamp: performance.now() })
    events$.complete()
  }
  function onKey(event: KeyboardEvent) {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === 'Delete') return void disconnect()
    const key = event.key.toUpperCase()
    const move = key + (event.shiftKey ? "'" : '')
    if (!isMove(move)) return
    facelets = turnFacelets(facelets, move)
    const timestamp = performance.now()
    events$.next({
      type: 'MOVE', move, serial: ++serial % 256, timestamp,
      face: faces.findIndex(face => face === key), direction: event.shiftKey ? 1 : 0,
      localTimestamp: timestamp, cubeTimestamp: timestamp,
    })
  }
  document.addEventListener('keydown', onKey)
  return {
    deviceName: 'Simulator', deviceMAC: '', events$, disconnect,
    async sendCubeCommand({ type }) {
      if (type === 'REQUEST_RESET') facelets = solved
      if (type === 'REQUEST_FACELETS') events$.next({
        type: 'FACELETS', timestamp: performance.now(), serial,
        facelets,
        state: { CP: [], CO: [], EP: [], EO: [] },
      })
    },
  }
}
