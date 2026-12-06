import { toDataURL } from 'qrcode'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { formatElapsedTime } from '../gameplay/LeaderboardStore.ts'
import type { Lobby, CreatedSession } from './protocol.ts'
import { HostSessionClient } from './HostSessionClient.ts'
import { MultiplayerSession } from './MultiplayerSession.ts'
import { rankResults } from './rankResults.ts'
import './host.css'

export class HostLobby {
  readonly client = new HostSessionClient()
  readonly root: HTMLElement
  private lobby?: Lobby
  private flight?: MultiplayerSession
  private readonly card: HTMLElement
  private readonly results: HTMLElement
  private readonly endFlight: HTMLButtonElement
  private readonly resetButton: HTMLButtonElement
  private sessionId?: string
  private countdownTimer?: number
  private disposed = false
  private qrRevision = 0
  private readonly select: HTMLSelectElement
  private readonly qr: HTMLImageElement
  private readonly qrHint: HTMLElement
  private readonly joinDetails: HTMLElement
  private readonly joinUrl: HTMLInputElement
  private readonly lanCheck: HTMLAnchorElement
  private readonly copyStatus: HTMLElement
  private readonly status: HTMLElement
  private readonly slots: HTMLOListElement
  private readonly onExit: () => void

  constructor(parent: HTMLElement, onExit: () => void) {
    this.onExit = onExit
    this.root = document.createElement('section')
    this.root.className = 'mp-shell'
    this.root.innerHTML = `
      <section class="mp-card" aria-labelledby="mp-title">
        <h2 id="mp-title">Multiplayer</h2>
        <p role="status" data-mp-status>Connecting to the LAN server…</p>
        <div class="mp-lobby">
          <div>
            <img data-mp-qr hidden width="240" height="240" alt="Multiplayer QR code">
            <p data-mp-qr-hint>Waiting for the server to create a session.</p>
            <label data-mp-interfaces hidden>Host network<select data-mp-select></select></label>
            <div class="mp-join-details" data-mp-join-details hidden>
              <label>Phone join URL<input data-mp-join-url type="url" readonly spellcheck="false"></label>
              <button data-mp-copy type="button">Copy join URL</button>
              <p data-mp-copy-status role="status"></p>
              <p>Phone connection test <a data-mp-lan-check target="_blank" rel="noopener"></a></p>
            </div>
            <p>Connect all phones to the host’s Wi-Fi or hotspot.</p>
          </div>
          <ol data-mp-slots aria-label="Pilot slots"></ol>
        </div>
        <button type="button" data-mp-exit>Back to main menu</button>
      </section>
      <button class="mp-end-flight" data-mp-end type="button" hidden>End session</button>
      <section class="mp-card mp-results" data-mp-results aria-labelledby="mp-results-title" hidden>
        <h2 id="mp-results-title">Flight results</h2>
        <ol data-mp-rank aria-label="Ranked pilots"></ol>
        <button type="button" data-mp-reset>New Multiplayer</button>
        <button type="button" data-mp-return>Back to main menu</button>
      </section>
    `
    this.status = this.root.querySelector('[data-mp-status]')!
    this.card = this.root.querySelector('.mp-card')!
    this.results = this.root.querySelector('[data-mp-results]')!
    this.endFlight = this.root.querySelector('[data-mp-end]')!
    this.resetButton = this.root.querySelector('[data-mp-reset]')!
    this.select = this.root.querySelector('[data-mp-select]')!
    this.qr = this.root.querySelector('[data-mp-qr]')!
    this.qrHint = this.root.querySelector('[data-mp-qr-hint]')!
    this.joinDetails = this.root.querySelector('[data-mp-join-details]')!
    this.joinUrl = this.root.querySelector('[data-mp-join-url]')!
    this.lanCheck = this.root.querySelector('[data-mp-lan-check]')!
    this.copyStatus = this.root.querySelector('[data-mp-copy-status]')!
    this.root.querySelector<HTMLButtonElement>('[data-mp-copy]')!.onclick = () => { void this.copyJoinUrl() }
    this.slots = this.root.querySelector('[data-mp-slots]')!
    this.select.addEventListener('change', () => { void this.renderQr(this.select.value) })
    this.root.querySelector<HTMLButtonElement>('[data-mp-exit]')!.onclick = () => this.exit()
    this.root.querySelector<HTMLButtonElement>('[data-mp-return]')!.onclick = () => this.exit()
    this.endFlight.onclick = () => this.exit()
    this.resetButton.onclick = () => { void this.reset() }
    parent.append(this.root)

    const socket = this.client.socket
    socket.on('session:lobby', this.updateLobby)
    socket.on('session:countdown', this.updateLobby)
    socket.on('session:started', this.updateLobby)
    socket.on('session:completed', this.updateLobby)
    socket.on('session:closed', ({ reason }) => this.showError(reason))
    socket.on('disconnect', () => this.showError('LAN server disconnected. Return to the menu to start a new session.'))
    this.countdownTimer = window.setInterval(() => this.renderStatus(), 100)
    void this.client.create().then((session) => this.setSession(session)).catch(() => {
      this.showError('Could not create a session. Check that npm run server is running and reload the lobby.')
    })
  }

  private setSession(session: CreatedSession): void {
    if (this.disposed) return
    this.sessionId = session.sessionId
    this.card.hidden = false
    this.results.hidden = true
    this.endFlight.hidden = true
    const previousOrigin = this.select.value ? new URL(this.select.value).origin : location.origin
    this.select.replaceChildren(
      ...(session.joinUrls.length > 1 ? [new Option('Choose your Wi-Fi or hotspot address', '')] : []),
      ...session.joinUrls.map((url) => new Option(new URL(url).host, url)),
    )
    const currentAddress = session.joinUrls.find((url) => new URL(url).origin === previousOrigin)
    const selectedAddress = currentAddress ?? session.preferredJoinUrl
    if (selectedAddress) this.select.value = selectedAddress
    this.root.querySelector<HTMLElement>('[data-mp-interfaces]')!.hidden = session.joinUrls.length <= 1
    this.updateLobby(session)
    if (session.joinUrls.length === 0) {
      this.showError('No LAN IPv4 address found. Connect to Wi-Fi or set MULTIPLAYER_PUBLIC_URL, then reopen this lobby.')
    } else {
      void this.renderQr(this.select.value)
    }
  }

  private readonly updateLobby = (lobby: Lobby): void => {
    if (this.disposed || lobby.sessionId !== this.sessionId) return
    this.lobby = lobby
    if (lobby.phase === 'lobby') {
      this.flight?.dispose()
      this.flight = undefined
    } else if (lobby.phase === 'countdown' || lobby.phase === 'playing') {
      try {
        this.flight ??= new MultiplayerSession(this.root, lobby.players, this.client, (message) => {
          this.client.close()
          this.showError(message)
        })
      } catch {
        this.client.cancel()
        this.showError('The split screen could not start. Check that WebGL is available and reopen the lobby.')
        return
      }
      this.flight.updateConnections(lobby.players)
      if (lobby.phase === 'playing' && lobby.startAtServerMs !== null) {
        this.flight.start(lobby.startAtServerMs)
        this.card.hidden = true
        this.endFlight.hidden = false
      }
    } else if (lobby.phase === 'completed') {
      this.showResults(lobby)
    }
    this.slots.replaceChildren(...GAME_CONFIG.multiplayer.slots.map((slot) => {
      const player = lobby.players.find((item) => item.slot === slot)
      const row = document.createElement('li')
      row.textContent = `P${slot} · ${player?.nickname ?? 'Open'}${player && !player.connected ? ' (reconnecting)' : ''}`
      return row
    }))
    this.renderStatus()
  }

  private renderStatus(): void {
    if (!this.lobby) return
    const { connectedCount, capacity, phase, startAtServerMs } = this.lobby
    const count = `${connectedCount}/${capacity} connected`
    const seconds = startAtServerMs === null ? 0 : Math.max(0, Math.ceil((startAtServerMs - this.client.serverNow()) / 1000))
    const next = phase === 'countdown' ? `Starting in ${seconds}s · ${count}` : count
    if (this.status.textContent !== next) this.status.textContent = next
  }

  private async renderQr(url: string): Promise<void> {
    const revision = ++this.qrRevision
    this.qr.hidden = true
    this.qrHint.hidden = false
    this.joinDetails.hidden = !url
    this.joinUrl.value = url
    this.copyStatus.textContent = ''
    this.qrHint.textContent = url ? 'Generating QR code…' : 'Choose the host network to show the QR code.'
    if (!url) return
    this.lanCheck.href = new URL('/lan-check', url).href
    this.lanCheck.textContent = this.lanCheck.href
    try {
      const source = await toDataURL(url, { width: 240, margin: 4, errorCorrectionLevel: 'M' })
      if (this.disposed || revision !== this.qrRevision) return
      this.qr.src = source
      this.qr.hidden = false
      this.qrHint.textContent = `Scan with your phone to join · ${new URL(url).host}`
    } catch {
      if (this.disposed || revision !== this.qrRevision) return
      this.qrHint.textContent = 'Could not generate the QR code. Use the phone join URL below.'
    }
  }

  private async copyJoinUrl(): Promise<void> {
    const url = this.joinUrl.value
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        copied = true
      }
    } catch { /* Plain HTTP may require selecting the URL instead. */ }
    if (url !== this.joinUrl.value || this.disposed) return
    if (!copied) {
      this.joinUrl.select()
      copied = document.execCommand('copy')
    }
    this.copyStatus.textContent = copied ? 'Join URL copied.' : 'Join URL selected. Press Ctrl+C to copy.'
  }

  private showError(message: string): void {
    if (this.disposed) return
    this.lobby = undefined
    this.flight?.dispose()
    this.flight = undefined
    this.card.hidden = false
    this.results.hidden = this.endFlight.hidden = this.qr.hidden = true
    this.qr.removeAttribute('src')
    this.qrHint.hidden = this.joinDetails.hidden = true
    this.select.replaceChildren()
    this.root.querySelector<HTMLElement>('[data-mp-interfaces]')!.hidden = true
    this.slots.replaceChildren()
    this.qrRevision++
    this.status.textContent = message
  }

  private showResults(lobby: Lobby): void {
    const ranking = rankResults(lobby.players)
    this.results.querySelector('[data-mp-rank]')!.replaceChildren(...ranking.map((result, index) => {
      const row = document.createElement('li')
      const identity = document.createElement('strong')
      const totals = document.createElement('span')
      identity.textContent = `${index === 0 ? 'Winner · ' : ''}P${result.slot} · ${result.nickname}`
      totals.textContent = `${result.score.toLocaleString()} pts · ${formatElapsedTime(result.elapsedTime)}`
      row.classList.toggle('is-winner', index === 0)
      row.append(identity, totals)
      return row
    }))
    this.endFlight.hidden = this.card.hidden = true
    this.results.hidden = false
    this.resetButton.focus()
  }

  private async reset(): Promise<void> {
    this.resetButton.disabled = true
    try {
      const session = await this.client.reset()
      if (this.disposed) return
      this.flight?.dispose()
      this.flight = undefined
      this.setSession(session)
    } catch (error) {
      this.showError(error instanceof Error ? error.message : 'Could not start a new session.')
    } finally {
      this.resetButton.disabled = false
    }
  }

  private exit(): void {
    if (this.lobby?.players.length && this.lobby.phase !== 'completed' && !window.confirm('Close this session for all pilots?')) return
    this.dispose()
    this.onExit()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    window.clearInterval(this.countdownTimer)
    this.flight?.dispose()
    this.client.cancel()
    this.root.remove()
  }
}
