import shuffle from '../../music/Algorithm_Shuffle_2026-12-19T213244.mp3'
import twist from '../../music/Algorithm_Twist_2026-12-19T213244.mp3'
import rhythm from '../../music/Twist_the_Rhythm_2026-12-19T213244.mp3'
import type { Song } from '../charts/songs.ts'

const sources: Record<string, string> = { shuffle, twist, rhythm }

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private cache?: { id: string; buffer: Promise<AudioBuffer> }
  private music?: AudioBufferSourceNode
  private playback?: GainNode
  private start = 0
  private from = 0
  muted = false

  // Must be called directly from a click to unlock audio on mobile.
  async unlock() {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = this.muted ? 0 : 0.83
      this.master.connect(this.context.destination)
    }
    await this.context.resume()
  }

  mute(value: boolean) {
    this.muted = value
    if (this.context) this.master!.gain.setTargetAtTime(value ? 0 : 0.83, this.context.currentTime, 0.015)
  }

  load(song: Song) {
    if (this.cache?.id === song.id) return this.cache.buffer
    const buffer = fetch(sources[song.id], { signal: AbortSignal.timeout(30000) }).then(response => {
      if (!response.ok) throw new Error('Track unavailable')
      return response.arrayBuffer()
    }).then(bytes => this.context!.decodeAudioData(bytes))
    this.cache = { id: song.id, buffer }
    buffer.catch(() => { if (this.cache?.buffer === buffer) this.cache = undefined })
    return buffer
  }

  play(buffer: AudioBuffer, fromMs: number, endMs: number, beatMs: number, countIn: boolean) {
    this.stop()
    const ctx = this.context!
    const intro = countIn ? 4 * beatMs / 1000 : 0
    this.start = ctx.currentTime + 0.06 + intro
    this.from = fromMs
    this.playback = ctx.createGain()
    this.playback.connect(this.master!)
    if (countIn) {
      for (let i = 0; i < 4; i++) {
        this.beep(i === 3 ? 1050 : 700, this.start - intro + i * beatMs / 1000, this.playback, 0.16)
      }
    }
    const duration = (endMs - fromMs) / 1000
    const fade = ctx.createGain()
    fade.gain.setValueAtTime(0, this.start)
    fade.gain.linearRampToValueAtTime(0.9, this.start + Math.min(0.025, duration / 4))
    fade.gain.setValueAtTime(0.9, this.start + Math.max(duration * 0.5, duration - 0.38))
    fade.gain.linearRampToValueAtTime(0, this.start + duration)
    fade.connect(this.playback)
    this.music = ctx.createBufferSource()
    this.music.buffer = buffer
    this.music.connect(fade)
    this.music.start(this.start, fromMs / 1000, duration)
  }

  // Align DOM events and animation frames with the sample reaching the
  // speakers, including devices with an appreciable audio output buffer.
  clock(timestamp = performance.now()) {
    const ctx = this.context!
    const output = ctx.getOutputTimestamp?.()
    const elapsed = output?.performanceTime && output.contextTime && ctx.state === 'running'
      ? (output.contextTime - this.start) * 1000 + timestamp - output.performanceTime
      : (ctx.currentTime - this.start) * 1000 + timestamp - performance.now()
    return { elapsed, position: this.from + elapsed, from: this.from }
  }

  hit(perfect: boolean) {
    this.beep(perfect ? 1320 : 990, this.context!.currentTime, this.master!, 0.075)
  }

  private beep(frequency: number, time: number, output: GainNode, volume: number) {
    const ctx = this.context!
    const tone = ctx.createOscillator()
    const envelope = ctx.createGain()
    tone.frequency.setValueAtTime(frequency, time)
    tone.frequency.exponentialRampToValueAtTime(frequency * 1.5, time + 0.065)
    envelope.gain.setValueAtTime(0, time)
    envelope.gain.linearRampToValueAtTime(volume, time + 0.004)
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.1)
    tone.connect(envelope).connect(output)
    tone.start(time)
    tone.stop(time + 0.11)
  }

  stop() {
    this.music?.stop()
    this.playback?.disconnect()
    this.music = undefined
    this.playback = undefined
  }
}
