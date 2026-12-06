import { randomBytes } from 'node:crypto'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { normalizeNickname } from '../src/shared/Nickname.ts'
import { isRecord, isSequence, readInput, readResult } from './protocol.js'

const config = GAME_CONFIG.multiplayer
const token = () => randomBytes(24).toString('base64url')
const publicPlayer = ({ playerId, slot, nickname, socket, status, result }) => ({
  playerId, slot, nickname, connected: !!socket, status, ...result,
})

export class SessionManager {
  sessions = new Map()
  timer
  links

  constructor(links, saveResult = () => {}) {
    this.links = links
    this.saveResult = saveResult
    this.timer = setInterval(() => this.sweep(Date.now()), 100)
    this.timer.unref()
  }

  bind(socket) {
    socket.on('session:create', (ack) => this.reply(ack, () => this.create(socket)))
    socket.on('session:clock', (ack) => this.reply(ack, () => ({ serverNow: Date.now() })))
    socket.on('session:join', (data, ack) => this.reply(ack, () => this.join(socket, data)))
    socket.on('host:cancel', (data, ack) => this.reply(ack, () => {
      this.close(this.hostSession(socket, data), 'Host closed the session.')
      return {}
    }))
    socket.on('host:reset', (data, ack) => this.reply(ack, () => {
      const session = this.hostSession(socket, data)
      this.close(session, 'Host reset the session.', 'session:reset')
      return this.create(socket)
    }))
    socket.on('host:player-finished', (data, ack) => this.reply(ack, () => this.finish(socket, data)))
    socket.on('host:player-state', (data) => this.publishPlayerState(socket, data))
    socket.on('controller:input', (data) => {
      const player = this.activeController(socket)
      const input = readInput(data)
      if (player && input) this.acceptInput(socket.data.session, player, input)
    })
    socket.on('controller:neutral', (sequence) => {
      const player = this.activeController(socket)
      if (!player || !isSequence(sequence) || sequence <= player.sequence) return
      player.sequence = sequence
      this.clearInput(socket.data.session, player)
    })
    socket.on('controller:release', (data) => {
      const player = this.activeController(socket)
      if (!player || !isRecord(data) || !isSequence(data.sequence) || data.sequence <= player.sequence
          || !['movement', 'fire'].includes(data.control)) return
      player.sequence = data.sequence
      const previous = player.input
      if (!previous) return
      const input = data.control === 'movement'
        ? { ...previous, sequence: data.sequence, x: 0, y: 0 }
        : { ...previous, sequence: data.sequence, fire: false }
      if (input.x === previous.x && input.y === previous.y && input.fire === previous.fire) return
      this.forwardInput(socket.data.session, player, input)
    })
    socket.on('controller:activate', (sequence) => {
      const player = this.activeController(socket)
      const now = Date.now()
      if (!player || !isSequence(sequence) || sequence <= player.activationSequence
          || now - player.lastActivation < config.activationIntervalMs) return
      player.lastActivation = now
      player.activationSequence = sequence
      socket.data.session.host.emit('controller:activate', { slot: player.slot, sequence })
    })
    socket.on('disconnect', () => this.disconnect(socket))
  }

  reply(ack, action) {
    if (typeof ack !== 'function') return
    try {
      ack({ ok: true, data: action() })
    } catch (error) {
      ack({ ok: false, error: error.message })
    }
  }

  create(socket) {
    if (socket.data.session) throw Error('This connection already belongs to a session.')
    if (this.sessions.size >= 16) throw Error('The server has too many active lobbies.')
    const sessionId = token()
    const hostToken = token()
    const joinOptions = this.links(socket, sessionId)
    const session = { sessionId, hostToken, host: socket, players: [], phase: 'lobby', startAtServerMs: null, timer: undefined }
    this.sessions.set(sessionId, session)
    socket.data.session = session
    return { ...this.snapshot(session), hostToken, ...joinOptions }
  }

  join(socket, data) {
    if (!isRecord(data) || typeof data.sessionId !== 'string') throw Error('Invalid session link.')
    if (socket.data.session) throw Error('This connection already belongs to a session.')
    const session = this.sessions.get(data.sessionId)
    if (!session) throw Error('Session closed or unavailable. Scan the host’s current QR code.')
    const now = Date.now()
    this.expireReservations(session, now)
    let player
    if (data.reconnectToken !== undefined) {
      player = session.players.find((p) => p.reconnectToken && p.reconnectToken === data.reconnectToken)
      if (!player || player.reservedUntil <= now) throw Error('Reconnect reservation expired.')
      if (player.socket) throw Error('This pilot slot is still connected. Wait a moment and retry.')
    } else {
      if (session.players.length >= config.slots.length) throw Error('This session is full.')
      if (session.phase !== 'lobby') throw Error('This flight has already started.')
      const nickname = typeof data.nickname === 'string' && data.nickname.length <= 256 ? normalizeNickname(data.nickname) : ''
      if (!nickname) throw Error('Enter a nickname.')
      if (session.players.some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) throw Error('That nickname is already in use.')
      const slot = config.slots.find((candidate) => !session.players.some((p) => p.slot === candidate))
      player = { playerId: token(), reconnectToken: token(), slot, nickname, status: 'waiting' }
      session.players.push(player)
    }
    const reconnecting = !!data.reconnectToken
    Object.assign(player, {
      socket, reservedUntil: Infinity, sequence: -1, activationSequence: -1, lastActivation: 0,
      credit: 2, creditAt: now, lastInput: 0, input: undefined, lastPresentation: 0,
    })
    socket.data.session = session
    socket.data.player = player
    if (reconnecting) this.broadcast(session, 'player:reconnected', publicPlayer(player))
    this.checkCountdown(session)
    return { lobby: this.snapshot(session), player: publicPlayer(player), reconnectToken: player.reconnectToken }
  }

  hostSession(socket, data) {
    const session = socket.data.session
    if (!session || session.host !== socket || !isRecord(data) || session.hostToken !== data.hostToken) throw Error('Host authorization required.')
    return session
  }

  activeController(socket) {
    const player = socket.data.player
    return socket.data.session?.phase === 'playing' && player?.socket === socket && player.status === 'playing'
      ? player : undefined
  }

  acceptInput(session, player, input) {
    if (input.sequence <= player.sequence) return
    const now = Date.now()
    player.credit = Math.min(2, player.credit + (now - player.creditAt) * config.maxInputHz / 1000)
    player.creditAt = now
    if (player.credit < 1) return
    player.credit -= 1
    player.sequence = input.sequence
    player.lastInput = now
    this.forwardInput(session, player, input)
  }

  forwardInput(session, player, input) {
    player.input = input
    session.host.emit('controller:state', { slot: player.slot, input })
  }

  clearInput(session, player) {
    if (!player.input) return
    const { x, y, fire } = player.input
    player.input = undefined
    if (!x && !y && !fire) return
    session.host.emit('controller:neutral', { slot: player.slot, sequence: player.sequence })
  }

  checkCountdown(session) {
    if (session.phase === 'lobby' && session.players.filter((p) => p.socket).length === config.slots.length) {
      session.phase = 'countdown'
      session.startAtServerMs = Date.now() + config.countdownSeconds * 1000
      session.timer = setTimeout(() => {
        if (session.phase !== 'countdown') return
        session.phase = 'playing'
        session.players.forEach((p) => { p.status = 'playing' })
        this.broadcast(session, 'session:started', this.snapshot(session))
      }, config.countdownSeconds * 1000)
      this.broadcast(session, 'session:countdown', this.snapshot(session))
    }
    this.broadcast(session, 'session:lobby', this.snapshot(session))
  }

  snapshot(session) {
    return {
      sessionId: session.sessionId, phase: session.phase, startAtServerMs: session.startAtServerMs,
      countdownSeconds: config.countdownSeconds, serverNow: Date.now(),
      players: session.players.map(publicPlayer).sort((a, b) => a.slot - b.slot),
      connectedCount: session.players.filter((p) => p.socket).length, capacity: config.slots.length,
    }
  }

  broadcast(session, event, payload) {
    session.host.emit(event, payload)
    session.players.forEach((p) => p.socket?.emit(event, payload))
  }

  disconnect(socket) {
    const { session, player } = socket.data
    if (!session) return
    if (session.host === socket) {
      this.close(session, 'Host disconnected. Scan a new QR code when the host is ready.')
      return
    }
    if (player?.socket !== socket) return
    this.clearInput(session, player)
    player.socket = undefined
    player.reservedUntil = Date.now() + config.reconnectMs
    if (session.phase === 'countdown') {
      clearTimeout(session.timer)
      session.phase = 'lobby'
      session.startAtServerMs = null
    }
    this.broadcast(session, 'player:disconnected', publicPlayer(player))
    this.broadcast(session, 'session:lobby', this.snapshot(session))
  }

  finish(socket, data) {
    const session = this.hostSession(socket, data)
    const player = session.players.find((p) => p.slot === data.slot)
    const result = readResult(data)
    if (!player || !result || !['playing', 'completed'].includes(session.phase)) throw Error('Invalid player result.')
    if (player.status === 'finished') return {}
    this.saveResult({ ...result, nickname: player.nickname, mode: 'multiplayer', resultKey: `multiplayer:${session.sessionId}:${player.slot}` })
    this.clearInput(session, player)
    player.status = 'finished'
    player.result = result
    if (session.players.every((p) => p.status === 'finished')) {
      session.phase = 'completed'
      this.broadcast(session, 'session:completed', this.snapshot(session))
    } else {
      this.broadcast(session, 'session:lobby', this.snapshot(session))
    }
    return {}
  }

  publishPlayerState(socket, data) {
    let session
    try { session = this.hostSession(socket, data) } catch { return }
    if (session.phase !== 'playing') return
    const player = session.players.find((p) => p.slot === data.slot)
    const now = Date.now()
    if (!player?.socket || player.status !== 'playing' || now - player.lastPresentation < 80) return
    const inventory = data.inventory
    if (inventory !== null && (!isRecord(inventory) || typeof inventory.name !== 'string'
        || inventory.name.length > 50 || typeof inventory.icon !== 'string'
        || !/^\/icons\/[a-z-]+\.svg$/.test(inventory.icon))) return
    player.lastPresentation = now
    player.socket.emit('player:state', { inventory: inventory === null ? null : { name: inventory.name, icon: inventory.icon } })
  }

  expireReservations(session, now) {
    let changed = false
    session.players = session.players.filter((p) => {
      if (p.socket || p.reservedUntil > now) return true
      p.reconnectToken = undefined
      if (session.phase !== 'lobby') return true
      changed = true
      return false
    })
    return changed
  }

  sweep(now) {
    for (const session of this.sessions.values()) {
      if (this.expireReservations(session, now)) this.broadcast(session, 'session:lobby', this.snapshot(session))
      if (session.phase === 'playing') {
        session.players.forEach((p) => {
          if (p.input && now - p.lastInput >= config.inputTimeoutMs) this.clearInput(session, p)
        })
      }
    }
  }

  close(session, reason, event = 'session:closed') {
    clearTimeout(session.timer)
    this.sessions.delete(session.sessionId)
    session.phase = 'closed'
    this.broadcast(session, event, { sessionId: session.sessionId, reason })
    delete session.host.data.session
    session.players.forEach(({ socket }) => {
      if (!socket) return
      delete socket.data.session
      delete socket.data.player
    })
  }

  dispose() {
    clearInterval(this.timer)
    this.sessions.forEach((session) => this.close(session, 'Server stopped.'))
  }
}
