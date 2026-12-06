import type { PlayerSlot } from './SplitScreenRenderer.ts'

export interface ControllerInput {
  sequence: number
  x: number
  y: number
  fire: boolean
}

export interface PlayerSummary {
  playerId: string
  slot: PlayerSlot
  nickname: string
  connected: boolean
  status: 'waiting' | 'playing' | 'finished'
  score?: number
  elapsedTime?: number
}

export interface Lobby {
  sessionId: string
  phase: 'lobby' | 'countdown' | 'playing' | 'completed'
  startAtServerMs: number | null
  countdownSeconds: number
  serverNow: number
  players: PlayerSummary[]
  connectedCount: number
  capacity: number
}

export interface CreatedSession extends Lobby {
  hostToken: string
  joinUrls: string[]
  preferredJoinUrl: string | null
}

export interface JoinedSession {
  lobby: Lobby
  player: PlayerSummary
  reconnectToken: string
}

export interface PlayerPresentation {
  inventory: { name: string; icon: string } | null
}

export type Reply<T = object> = { ok: true; data: T } | { ok: false; error: string }
type Ack<T = object> = (reply: Reply<T>) => void
type Terminal = { sessionId: string; reason: string }
type HostAuth = { hostToken: string }

export interface ServerEvents {
  'session:lobby': (lobby: Lobby) => void
  'session:countdown': (lobby: Lobby) => void
  'session:started': (lobby: Lobby) => void
  'session:completed': (lobby: Lobby) => void
  'session:closed': (event: Terminal) => void
  'session:reset': (event: Terminal) => void
  'player:disconnected': (player: PlayerSummary) => void
  'player:reconnected': (player: PlayerSummary) => void
  'player:state': (state: PlayerPresentation) => void
  'controller:state': (state: { slot: PlayerSlot; input: ControllerInput }) => void
  'controller:neutral': (state: { slot: PlayerSlot; sequence: number }) => void
  'controller:activate': (state: { slot: PlayerSlot; sequence: number }) => void
}

export interface ClientEvents {
  'session:create': (ack: Ack<CreatedSession>) => void
  'session:clock': (ack: Ack<{ serverNow: number }>) => void
  'session:join': (data: { sessionId: string; nickname?: string; reconnectToken?: string }, ack: Ack<JoinedSession>) => void
  'host:cancel': (data: HostAuth, ack: Ack) => void
  'host:reset': (data: HostAuth, ack: Ack<CreatedSession>) => void
  'host:player-finished': (data: HostAuth & { slot: PlayerSlot; score: number; elapsedTime: number }, ack: Ack) => void
  'host:player-state': (data: HostAuth & PlayerPresentation & { slot: PlayerSlot }) => void
  'controller:input': (input: ControllerInput) => void
  'controller:neutral': (sequence: number) => void
  'controller:release': (event: { sequence: number; control: 'movement' | 'fire' }) => void
  'controller:activate': (sequence: number) => void
}

export function unwrap<T>(reply: Reply<T>): T {
  if (!reply.ok) throw new Error(reply.error)
  return reply.data
}
