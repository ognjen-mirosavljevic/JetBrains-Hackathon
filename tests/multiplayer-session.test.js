import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { io } from 'socket.io-client'
import { buildJoinOptions, createLanServer } from '../server/index.js'
import { readInput } from '../server/protocol.js'
import { SessionManager } from '../server/SessionManager.js'
import { rankResults } from '../src/multiplayer/rankResults.ts'

async function fixture(t) {
  const server = createLanServer({ publicUrl: 'http://192.168.2.8:3000' })
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const url = `http://127.0.0.1:${server.http.address().port}`
  const sockets = []
  t.after(async () => {
    sockets.forEach((socket) => socket.disconnect())
    await server.close()
  })
  const connect = async () => {
    const socket = io(url, { forceNew: true, reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('connect_error', reject)
    })
    return socket
  }
  return Object.assign(connect, { url })
}

const emit = (socket, event, ...args) => socket.timeout(2500).emitWithAck(event, ...args)
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve))
const data = (reply) => {
  assert.equal(reply.ok, true, reply.error)
  return reply.data
}

test('LAN sessions validate joins, isolate hosts, cancel countdown, and reset with a fresh QR', { timeout: 15_000 }, async (t) => {
  const connect = await fixture(t)
  const host = await connect()
  const otherHost = await connect()
  const session = data(await emit(host, 'session:create'))
  const other = data(await emit(otherHost, 'session:create'))
  assert.notEqual(session.sessionId, other.sessionId)
  assert.equal(session.joinUrls[0], `http://192.168.2.8:3000/controller.html?session=${session.sessionId}`)
  assert.equal(session.preferredJoinUrl, session.joinUrls[0])
  assert.ok(!session.joinUrls[0].includes(session.hostToken))

  const phones = await Promise.all(Array.from({ length: 5 }, () => connect()))
  const join = (socket, nickname, sessionId = session.sessionId) => emit(socket, 'session:join', { sessionId, nickname })
  assert.match((await join(phones[0], 'Nick', 'invalid')).error, /closed/)
  assert.match((await join(phones[0], '  ')).error, /nickname/)
  const first = data(await join(phones[0], '  Ｐilot    One  '))
  assert.equal(first.player.nickname, 'Pilot One')
  assert.match((await join(phones[1], 'pilot one')).error, /already/)
  for (let index = 1; index < 4; index++) data(await join(phones[index], `Pilot ${index + 1}`))
  assert.match((await join(phones[4], 'Pilot 5')).error, /full/)
  assert.match((await emit(phones[0], 'host:cancel', { hostToken: session.hostToken })).error, /authorization/)
  assert.match((await emit(otherHost, 'host:cancel', { hostToken: session.hostToken })).error, /authorization/)

  const backToLobby = next(host, 'session:lobby')
  phones[0].disconnect()
  assert.equal((await backToLobby).phase, 'lobby')
  const reclaimed = data(await emit(phones[4], 'session:join', { sessionId: session.sessionId, reconnectToken: first.reconnectToken }))
  assert.equal(reclaimed.player.slot, 1)
  assert.equal(reclaimed.lobby.phase, 'countdown')
  const resetEvent = next(phones[4], 'session:reset')
  const fresh = data(await emit(host, 'host:reset', { hostToken: session.hostToken }))
  assert.equal((await resetEvent).sessionId, session.sessionId)
  assert.notEqual(fresh.sessionId, session.sessionId)
  assert.equal(fresh.connectedCount, 0)
  assert.match((await join(phones[4], 'Pilot 5')).error, /closed/)
  data(await emit(host, 'host:cancel', { hostToken: fresh.hostToken }))
})

test('input validation rejects nonfinite data and clamps out-of-range axes', () => {
  assert.equal(readInput({ sequence: 1, x: Infinity, y: 0, fire: true }), null)
  assert.equal(readInput({ sequence: -1, x: 0, y: 0, fire: false }), null)
  assert.deepEqual(readInput({ sequence: 1, x: 2, y: -2, fire: true }), { sequence: 1, x: 1, y: -1, fire: true })
})

test('QR defaults to the Wi-Fi address instead of a virtual adapter', () => {
  const virtual = { name: 'vEthernet (WSL)', address: '172.25.112.1' }
  const adapter = { name: 'Wi-Fi', address: '192.168.15.133' }
  const options = buildJoinOptions([virtual, adapter], '3000', 'session')
  assert.equal(options.preferredJoinUrl, 'http://192.168.15.133:3000/controller.html?session=session')
  assert.equal(options.joinUrls.length, 2)
  assert.equal(buildJoinOptions([virtual], '3000', 'session').preferredJoinUrl, null)
})

test('active Windows hotspot takes precedence and QR preserves the controller path and port', () => {
  const wifi = { name: 'Wi-Fi', address: '192.168.15.133' }
  const hotspot = { name: 'Local Area Connection* 10', address: '192.168.137.1' }
  const sessionId = 'sample+session&id'
  const { preferredJoinUrl } = buildJoinOptions([wifi, hotspot], 3000, sessionId)
  const url = new URL(preferredJoinUrl)
  assert.equal(url.origin, 'http://192.168.137.1:3000')
  assert.equal(url.pathname, '/controller.html')
  assert.equal(url.searchParams.get('session'), sessionId)
})

test('QR uses the LAN listener port for polling and WebSocket behind Vite', async (t) => {
  const server = createLanServer({ publicUrl: '' })
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const { port } = server.http.address()
  t.after(() => server.close())
  for (const transport of ['websocket', 'polling']) {
    const host = io(`http://127.0.0.1:${port}`, {
      transports: [transport],
      extraHeaders: transport === 'polling'
        ? { Connection: 'close' }
        : { Host: 'localhost:5173', Origin: 'http://localhost:5173' },
      forceNew: true,
      reconnection: false,
    })
    try {
      await new Promise((resolve, reject) => {
        host.once('connect', resolve)
        host.once('connect_error', reject)
      })
      const session = data(await emit(host, 'session:create'))
      if (!session.joinUrls.length) return t.skip('No non-loopback IPv4 address on this machine')
      for (const url of session.joinUrls) assert.equal(new URL(url).port, String(port), transport)
    } finally {
      host.disconnect()
    }
  }
})

test('host blocks foreign browser origins and loopback QR overrides', async (t) => {
  assert.throws(() => createLanServer({ publicUrl: 'http://127.0.0.1:3000' }), /reachable/)
  assert.throws(() => createLanServer({ publicUrl: 'http://[::ffff:127.0.0.1]:3000' }), /reachable/)
  const server = createLanServer()
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${server.http.address().port}/socket.io/?EIO=4&transport=polling`, {
    headers: { Origin: 'https://unrelated.example' },
  })
  assert.equal(response.status, 403)
  await response.text()
})

test('input budget caps bursts and an elapsed heartbeat clears held controls', (t) => {
  t.mock.method(Date, 'now', () => 100)
  const manager = new SessionManager(() => ({ joinUrls: [], preferredJoinUrl: null }))
  t.after(() => manager.dispose())
  const forwarded = []
  const player = { slot: 1, sequence: -1, credit: 2, creditAt: 100, socket: {} }
  const host = { emit: (...message) => forwarded.push(message), data: {} }
  const session = { phase: 'playing', host, players: [player] }
  manager.sessions.set('test', session)
  for (let sequence = 0; sequence < 100; sequence++) manager.acceptInput(session, player, { sequence, x: 1, y: 0, fire: true })
  assert.equal(forwarded.length, 2)
  manager.sweep(600)
  assert.deepEqual(forwarded[2], ['controller:neutral', { slot: 1, sequence: 1 }])
  manager.sessions.clear()
})

test('four controllers start together; authenticated input, release, activation and reconnect stay scoped', { timeout: 16_000 }, async (t) => {
  const connect = await fixture(t)
  const host = await connect()
  const { sessionId, hostToken } = data(await emit(host, 'session:create'))
  const phones = await Promise.all(Array.from({ length: 4 }, () => connect()))
  const started = next(host, 'session:started')
  const controllerStarts = Promise.all(phones.map((socket) => next(socket, 'session:started')))
  const joined = []
  for (let index = 0; index < 4; index++) {
    joined.push(data(await emit(phones[index], 'session:join', { sessionId, nickname: `Pilot ${index + 1}` })))
    assert.equal(joined[index].lobby.phase, index < 3 ? 'lobby' : 'countdown')
    assert.equal(joined[index].player.status, 'waiting')
  }
  assert.equal((await started).phase, 'playing')
  assert.ok((await controllerStarts).every((lobby) => lobby.phase === 'playing' && lobby.connectedCount === 4))
  const input = next(host, 'controller:state')
  phones[2].emit('controller:input', { slot: 1, sequence: 4, x: 0.5, y: -0.7, fire: true })
  assert.deepEqual(await input, { slot: 3, input: { sequence: 4, x: 0.5, y: -0.7, fire: true } })
  phones[2].emit('controller:input', { sequence: 3, x: 1, y: 0, fire: true })
  const release = next(host, 'controller:state')
  phones[2].emit('controller:release', { sequence: 5, control: 'fire' })
  assert.deepEqual(await release, { slot: 3, input: { sequence: 5, x: 0.5, y: -0.7, fire: false } })
  const activate = next(host, 'controller:activate')
  phones[2].emit('controller:activate', 1)
  assert.deepEqual(await activate, { slot: 3, sequence: 1 })
  const neutralized = next(host, 'controller:neutral')
  phones[2].disconnect()
  assert.deepEqual(await neutralized, { slot: 3, sequence: 5 })
  const reconnected = await connect()
  const restored = data(await emit(reconnected, 'session:join', { sessionId, reconnectToken: joined[2].reconnectToken }))
  assert.equal(restored.player.slot, 3)
  const fresh = next(host, 'controller:state')
  reconnected.emit('controller:input', { sequence: 1, x: 0, y: 0, fire: false })
  assert.deepEqual(await fresh, { slot: 3, input: { sequence: 1, x: 0, y: 0, fire: false } })
  const partial = next(host, 'session:lobby')
  data(await emit(host, 'host:player-finished', { hostToken, slot: 2, score: 100, elapsedTime: 10 }))
  assert.deepEqual((await partial).players.map(({ status }) => status), ['playing', 'finished', 'playing', 'playing'])
  data(await emit(host, 'host:player-finished', { hostToken, slot: 2, score: 999, elapsedTime: 1 }))
  data(await emit(host, 'host:player-finished', { hostToken, slot: 3, score: 100, elapsedTime: 10 }))
  data(await emit(host, 'host:player-finished', { hostToken, slot: 1, score: 100, elapsedTime: 8 }))
  const completed = next(host, 'session:completed')
  data(await emit(host, 'host:player-finished', { hostToken, slot: 4, score: 200, elapsedTime: 12 }))
  const results = await completed
  assert.deepEqual(rankResults(results.players).map(({ slot, score }) => [slot, score]), [[4, 200], [1, 100], [2, 100], [3, 100]])
  data(await emit(host, 'host:cancel', { hostToken }))
  const response = await fetch(connect.url + '/api/leaderboard')
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).map(({ score, elapsedTime, mode }) => [score, elapsedTime, mode]), [
    [200, 12, 'multiplayer'], [100, 8, 'multiplayer'], [100, 10, 'multiplayer'], [100, 10, 'multiplayer'],
  ])
})
