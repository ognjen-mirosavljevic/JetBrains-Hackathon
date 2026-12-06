import './controller.css'
import { io, type Socket } from 'socket.io-client'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { normalizeNickname } from '../shared/Nickname.ts'
import { unwrap, type ClientEvents, type JoinedSession, type Lobby, type PlayerPresentation, type ServerEvents } from '../multiplayer/protocol.ts'
import { TouchControls } from './TouchControls.ts'

const root = document.querySelector<HTMLElement>('#controller')!
root.innerHTML = `
  <header><h1 data-title>Multiplayer lobby</h1><p data-pilot hidden></p></header>
  <p data-status role="status">Connecting to host…</p>
  <form data-join hidden>
    <label for="nickname">Pilot nickname</label>
    <input id="nickname" name="nickname" autocomplete="nickname" maxlength="20" required>
    <button type="submit">Join flight</button>
  </form>
  <p data-error role="alert" hidden></p>
  <p data-network-help hidden><a href="/lan-check">Check the connection to the laptop</a></p>
  <ol data-slots aria-label="Pilot slots" hidden></ol>
  <section data-controls class="controls" aria-label="Flight controls" hidden>
    <p class="rotate-hint">Rotate to landscape for more room.</p>
    <div data-joystick class="joystick" aria-label="Steering joystick"><span data-thumb></span></div>
    <div class="actions">
      <button data-activate type="button" disabled><img data-item-icon alt="" hidden><span data-item>Inventory empty</span></button>
      <button data-fire type="button">Hold to fire</button>
    </div>
  </section>
`

function element<T extends HTMLElement>(selector: string): T {
  const node = root.querySelector<T>(selector)
  if (!node) throw new Error(`Missing controller element ${selector}`)
  return node
}

const title = element('[data-title]')
const status = element('[data-status]')
const pilot = element('[data-pilot]')
const form = element<HTMLFormElement>('[data-join]')
const nickname = element<HTMLInputElement>('#nickname')
const joinButton = element<HTMLButtonElement>('[type=submit]')
const error = element('[data-error]')
const networkHelp = element('[data-network-help]')
const slots = element('[data-slots]')
const controls = element('[data-controls]')
const joystick = element('[data-joystick]')
const thumb = element('[data-thumb]')
const fire = element<HTMLButtonElement>('[data-fire]')
const activate = element<HTMLButtonElement>('[data-activate]')
const itemIcon = element<HTMLImageElement>('[data-item-icon]')
const itemName = element('[data-item]')

const sessionId = new URLSearchParams(location.search).get('session')
const storageKey = `debug-the-sky:controller:${sessionId}`
const socket: Socket<ServerEvents, ClientEvents> = io({ autoConnect: false })
const touch = new TouchControls()
const handlers = new AbortController()
const listener = { signal: handlers.signal }
let reconnectToken: string | undefined
try { reconnectToken = sessionStorage.getItem(storageKey) ?? undefined } catch { /* reconnect works in memory */ }
let player: JoinedSession['player'] | undefined
let lobby: Lobby | undefined
let offset = 0
let inventory: PlayerPresentation['inventory'] = null
let inputSequence = 0
let activationSequence = 0
let joinAttempt = 0
let closed = false

function showError(message = ''): void {
  error.textContent = message
  error.hidden = !message
}

function isPlayable(): boolean {
  return !closed && socket.connected && !document.hidden && lobby?.phase === 'playing' && player?.status === 'playing'
}

function updateInventory(next: PlayerPresentation['inventory']): void {
  const changed = inventory?.name !== next?.name || inventory?.icon !== next?.icon
  inventory = next
  if (changed) {
    itemName.textContent = next?.name ?? 'Inventory empty'
    itemIcon.hidden = !next
    if (next) itemIcon.src = next.icon
    else itemIcon.removeAttribute('src')
  }
  activate.disabled = !next || !isPlayable()
}

function updateThumb(): void {
  thumb.style.translate = `${touch.x * 75}% ${-touch.y * 75}%`
  fire.classList.toggle('is-held', touch.fire)
}

function neutralize(): void {
  const { joystickPointer, firePointer } = touch
  touch.reset()
  if (joystickPointer !== null && joystick.hasPointerCapture(joystickPointer)) joystick.releasePointerCapture(joystickPointer)
  if (firePointer !== null && fire.hasPointerCapture(firePointer)) fire.releasePointerCapture(firePointer)
  if (socket.connected && player) socket.emit('controller:neutral', ++inputSequence)
  updateThumb()
}

function renderStatus(): void {
  if (!lobby || !socket.connected || !player || closed) return
  const count = `${lobby.connectedCount}/${lobby.capacity} connected`
  const seconds = Math.max(0, Math.ceil(((lobby.startAtServerMs ?? 0) - Date.now() - offset) / 1000))
  const message = lobby.phase === 'completed'
    ? 'Flight complete. See the host screen for results.'
    : player.status === 'finished'
      ? 'Your flight has ended. Other pilots are still flying.'
      : lobby.phase === 'playing' ? 'Connected'
        : lobby.phase === 'countdown' ? `Starting in ${seconds}s · ${count}` : `Waiting for all pilots · ${count}`
  if (status.textContent !== message) status.textContent = message
}

function updateLobby(next: Lobby): void {
  if (next.sessionId !== sessionId || closed) return
  lobby = next
  if (!player) return
  player = next.players.find((entry) => entry.playerId === player?.playerId) ?? player
  title.textContent = next.phase === 'playing' && player.status === 'playing' ? 'Flight controller' : 'Multiplayer lobby'
  pilot.textContent = `P${player.slot} · ${player.nickname}`
  pilot.hidden = false
  const playing = isPlayable()
  if (!playing && !controls.hidden) neutralize()
  controls.hidden = !playing
  slots.hidden = next.phase !== 'lobby' && next.phase !== 'countdown'
  if (!slots.hidden) {
    slots.replaceChildren(...GAME_CONFIG.multiplayer.slots.map((slot) => {
      const row = document.createElement('li')
      const entry = next.players.find((item) => item.slot === slot)
      row.textContent = `P${slot} · ${entry?.nickname ?? 'Open'}${entry && !entry.connected ? ' (reconnecting)' : ''}`
      return row
    }))
  }
  updateInventory(playing ? inventory : null)
  renderStatus()
}

function saveToken(value?: string): void {
  reconnectToken = value
  try {
    if (value) sessionStorage.setItem(storageKey, value)
    else sessionStorage.removeItem(storageKey)
  } catch { /* storage is optional */ }
}

async function join(reconnect: boolean): Promise<void> {
  if (!sessionId || !socket.connected || closed) return
  const attempt = ++joinAttempt
  joinButton.disabled = true
  showError()
  try {
    const response = unwrap<JoinedSession>(await socket.timeout(5000).emitWithAck('session:join', reconnect
      ? { sessionId, reconnectToken } : { sessionId, nickname: normalizeNickname(nickname.value) }))
    if (attempt !== joinAttempt || closed) return
    player = response.player
    saveToken(response.reconnectToken)
    inputSequence = activationSequence = 0
    touch.reset()
    updateThumb()
    form.hidden = true
    updateLobby(response.lobby)
  } catch (reason) {
    if (attempt !== joinAttempt || closed) return
    const message = reason instanceof Error ? reason.message : 'Could not join.'
    if (reconnect && /expired|closed|unavailable/i.test(message)) saveToken()
    status.textContent = 'Enter your nickname to join the waiting lobby.'
    showError(message)
    nickname.required = !reconnectToken
    nickname.disabled = !!reconnectToken
    joinButton.textContent = reconnectToken ? 'Retry reconnect' : 'Join flight'
    form.hidden = false
  } finally {
    if (attempt === joinAttempt) joinButton.disabled = false
  }
}

function close(reason: string): void {
  neutralize()
  closed = true
  joinAttempt++
  saveToken()
  socket.disconnect()
  form.hidden = slots.hidden = controls.hidden = true
  title.textContent = 'Multiplayer lobby'
  status.textContent = reason
}

socket.on('connect', () => {
  networkHelp.hidden = true
  offset = 0
  const sent = Date.now()
  void socket.timeout(3000).emitWithAck('session:clock').then((reply) => {
    offset = unwrap<{ serverNow: number }>(reply).serverNow - (sent + Date.now()) / 2
  }).catch(() => {})
  if (reconnectToken) {
    status.textContent = 'Reclaiming your pilot slot…'
    void join(true)
  } else {
    status.textContent = 'Enter your nickname to join the waiting lobby.'
    form.hidden = false
  }
})
socket.on('disconnect', () => {
  if (closed) return
  joinAttempt++
  neutralize()
  lobby = player = undefined
  updateInventory(null)
  form.hidden = slots.hidden = controls.hidden = true
  title.textContent = 'Multiplayer lobby'
  status.textContent = 'Connection lost. Reconnecting…'
  networkHelp.hidden = false
})
socket.on('connect_error', () => {
  if (closed) return
  networkHelp.hidden = false
  status.textContent = `Could not connect to ${location.host}. Check that both devices are on the same Wi-Fi and that the LAN server is running. Retrying…`
})
socket.on('session:lobby', updateLobby)
socket.on('session:countdown', updateLobby)
socket.on('session:started', updateLobby)
socket.on('session:completed', updateLobby)
socket.on('session:closed', ({ reason }) => close(reason))
socket.on('session:reset', ({ reason }) => close(`${reason} Scan the new QR code.`))
socket.on('player:state', ({ inventory: next }) => updateInventory(next))
form.addEventListener('submit', (event) => {
  event.preventDefault()
  void join(!!reconnectToken)
}, listener)

function steer(event: PointerEvent): void {
  if (touch.joystickPointer !== event.pointerId) return
  const bounds = joystick.getBoundingClientRect()
  const radius = bounds.width / 2
  touch.aim(event.pointerId, (event.clientX - bounds.left - radius) / radius, -(event.clientY - bounds.top - radius) / radius)
  updateThumb()
}

joystick.addEventListener('pointerdown', (event) => {
  if (!isPlayable() || event.button !== 0 || !touch.claimJoystick(event.pointerId)) return
  event.preventDefault()
  joystick.setPointerCapture(event.pointerId)
  steer(event)
}, listener)
joystick.addEventListener('pointermove', steer, listener)
fire.addEventListener('pointerdown', (event) => {
  if (!isPlayable() || event.button !== 0 || !touch.claimFire(event.pointerId)) return
  event.preventDefault()
  fire.setPointerCapture(event.pointerId)
  updateThumb()
}, listener)
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  joystick.addEventListener(name, (event) => {
    if (!touch.releaseJoystick(event.pointerId)) return
    if (isPlayable()) socket.emit('controller:release', { sequence: ++inputSequence, control: 'movement' })
    updateThumb()
  }, listener)
  fire.addEventListener(name, (event) => {
    if (!touch.releaseFire(event.pointerId)) return
    if (isPlayable()) socket.emit('controller:release', { sequence: ++inputSequence, control: 'fire' })
    updateThumb()
  }, listener)
}
activate.addEventListener('click', () => {
  if (!isPlayable() || !inventory) return
  socket.emit('controller:activate', ++activationSequence)
}, listener)
controls.addEventListener('contextmenu', (event) => event.preventDefault(), listener)
window.addEventListener('blur', neutralize, listener)
window.addEventListener('pagehide', neutralize, listener)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) neutralize()
  if (lobby) updateLobby(lobby)
}, listener)

const ticker = window.setInterval(() => {
  renderStatus()
  if (isPlayable()) {
    socket.volatile.emit('controller:input', { sequence: ++inputSequence, x: touch.x, y: touch.y, fire: touch.fire })
  }
}, 1000 / GAME_CONFIG.multiplayer.inputHz)

if (sessionId && /^[\w-]{32}$/.test(sessionId)) socket.connect()
else close('Invalid join link. Scan the QR code on the host screen.')

if (import.meta.hot) import.meta.hot.dispose(() => {
  neutralize()
  handlers.abort()
  window.clearInterval(ticker)
  socket.removeAllListeners()
  socket.disconnect()
})
