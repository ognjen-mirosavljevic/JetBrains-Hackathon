import { io, type Socket } from 'socket.io-client'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { unwrap, type ClientEvents, type CreatedSession, type PlayerPresentation, type ServerEvents } from './protocol.ts'
import type { PlayerSlot } from './SplitScreenRenderer.ts'
import { RemoteInput } from './RemoteInput.ts'

export class HostSessionClient {
  readonly socket: Socket<ServerEvents, ClientEvents> = io({ autoConnect: false, reconnection: false })
  readonly inputs = new Map(GAME_CONFIG.multiplayer.slots.map((slot) => [slot, new RemoteInput()]))
  private session?: CreatedSession
  private clockOffset = 0

  constructor() {
    this.socket.on('controller:state', ({ slot, input }) => this.inputs.get(slot)?.accept(input))
    this.socket.on('controller:neutral', ({ slot, sequence }) => this.inputs.get(slot)?.clear(sequence))
    this.socket.on('controller:activate', ({ slot, sequence }) => this.inputs.get(slot)?.requestActivation(sequence))
    this.socket.on('player:disconnected', ({ slot }) => this.inputs.get(slot)?.clear())
    this.socket.on('player:reconnected', ({ slot }) => this.inputs.get(slot)?.reset())
    this.socket.on('session:reset', () => this.resetInputs())
    this.socket.on('session:closed', () => this.resetInputs())
    this.socket.on('disconnect', () => this.resetInputs())
  }

  async create(): Promise<CreatedSession> {
    this.socket.connect()
    const session = unwrap<CreatedSession>(await this.socket.timeout(5000).emitWithAck('session:create'))
    this.session = session
    this.clockOffset = session.serverNow - Date.now()
    const sent = Date.now()
    void this.socket.timeout(3000).emitWithAck('session:clock').then((reply) => {
      this.clockOffset = unwrap<{ serverNow: number }>(reply).serverNow - (sent + Date.now()) / 2
    }).catch(() => {})
    return session
  }

  serverNow(): number { return Date.now() + this.clockOffset }

  async reset(): Promise<CreatedSession> {
    const session = unwrap<CreatedSession>(await this.socket.timeout(5000).emitWithAck('host:reset', this.auth()))
    this.session = session
    return session
  }

  async finish(slot: PlayerSlot, score: number, elapsedTime: number): Promise<void> {
    const payload = { ...this.auth(), slot, score, elapsedTime }
    const submit = () => this.socket.timeout(3500).emitWithAck('host:player-finished', payload)
    const reply = await submit().catch((error: unknown) => {
      if (!this.socket.connected || this.session?.hostToken !== payload.hostToken) throw error
      return submit()
    })
    unwrap(reply)
  }

  publish(slot: PlayerSlot, state: PlayerPresentation): void {
    if (this.socket.connected) this.socket.volatile.emit('host:player-state', { ...this.auth(), slot, ...state })
  }

  cancel(): void {
    if (this.session && this.socket.connected) this.socket.emit('host:cancel', this.auth(), () => {})
    this.close()
  }

  close(): void {
    this.socket.disconnect()
    this.socket.removeAllListeners()
    this.session = undefined
    this.resetInputs()
  }

  private resetInputs(): void { this.inputs.forEach((input) => input.reset()) }

  private auth(): { hostToken: string } {
    if (!this.session) throw new Error('No active LAN session.')
    return { hostToken: this.session.hostToken }
  }
}
