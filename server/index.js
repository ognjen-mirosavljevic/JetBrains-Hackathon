import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { SessionManager } from './SessionManager.js'

const isLoopback = (hostname) => /^localhost\.?$/i.test(hostname) || /^127\./.test(hostname) || hostname === '[::1]'
const isLocalOnly = (hostname) => isLoopback(hostname) || hostname === '0.0.0.0'
  || hostname === '[::]' || /^\[::ffff:7f[\da-f]{2}:/i.test(hostname)
const lanInterfaces = () => Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
  (addresses ?? []).filter((info) => info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.'))
    .map(({ address }) => ({ name, address })))

export function buildJoinOptions(interfaces, port, sessionId, explicitOrigin) {
  const joinUrl = (base) => {
    const url = new URL('/controller.html', base)
    url.searchParams.set('session', sessionId)
    return url.href
  }
  if (explicitOrigin) {
    const preferredJoinUrl = joinUrl(explicitOrigin)
    return { joinUrls: [preferredJoinUrl], preferredJoinUrl }
  }

  const localUrl = (address) => {
    const origin = new URL(`http://${address}`)
    if (port) origin.port = String(port)
    return joinUrl(origin)
  }
  const joinUrls = [...new Set(interfaces.map(({ address }) => localUrl(address)))]
  // Windows Mobile Hotspot uses this default gateway on the private side of ICS.
  const hotspot = interfaces.find(({ address }) => address === '192.168.137.1')
  const wifi = interfaces.find(({ name }) => /^(wi[ -]?fi|wlan|wl[a-z0-9]+|wireless)(?:[\s\d-]|$)/i.test(name))
  const preferred = hotspot ?? wifi
  return { joinUrls, preferredJoinUrl: preferred ? localUrl(preferred.address) : null }
}

function parsePublicUrl(value) {
  if (!value) return null
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || isLocalOnly(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('MULTIPLAYER_PUBLIC_URL must be a reachable HTTP(S) origin without a path.')
  }
  return url
}

export function createLanServer({ publicUrl = process.env.MULTIPLAYER_PUBLIC_URL } = {}) {
  const explicit = parsePublicUrl(publicUrl)
  const app = express()
  app.disable('x-powered-by')
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
  const http = createServer(app)
  const io = new Server(http, {
    maxHttpBufferSize: 2048,
    allowRequest: (request, callback) => {
      try {
        const host = new URL('http://' + request.headers.host)
        const origin = request.headers.origin && new URL(request.headers.origin)
        const allowedHost = isLoopback(host.hostname) || lanInterfaces().some(({ address }) => address === host.hostname)
          || explicit?.host === host.host
        const allowedOrigin = !origin || (['http:', 'https:'].includes(origin.protocol) && origin.host === host.host)
        callback(null, !!allowedHost && allowedOrigin)
      } catch {
        callback(null, false)
      }
    },
  })
  const manager = new SessionManager((_socket, sessionId) => {
    // The handshake socket may close between polling requests. Use the listener's bound port.
    const listener = http.address()
    if (!listener || typeof listener === 'string') throw Error('The LAN server is not listening on a TCP port.')
    return buildJoinOptions(lanInterfaces(), listener.port, sessionId, explicit?.origin)
  })
  io.on('connection', (socket) => manager.bind(socket))
  return { http, io, close: async () => { manager.dispose(); await io.close() } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { http, close } = createLanServer()
  const port = Number(process.env.PORT ?? 3000)
  http.listen(port, '0.0.0.0', () => console.log(`LAN server listening on port ${port}`))
  const stop = () => { void close() }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
