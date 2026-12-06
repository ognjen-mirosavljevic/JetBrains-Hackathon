# JetBrains-Hackathon

Debug the Sky is a browser arcade flight game. Singleplayer uses WASD, mouse aim and fire, and Space to activate inventory. In Multiplayer, the host displays four independent flights in a 2×2 split screen. Pilots join from their phone browsers and use a joystick, hold-to-fire button, and inventory button.

## Run on the booth LAN

Use Node.js 24 and a desktop browser with WebGL 2. Install and build once before going offline:

```sh
npm ci
npm test
npm run build
npm run server
```

Open `http://localhost:3000` on the host and choose **Multiplayer**. The lobby shows a QR code for the detected Wi-Fi address. If you're using a different adapter or the lobby asks you to pick a network, choose the host's Wi-Fi or hotspot IPv4 address under **Host network**. On Windows, `ipconfig` shows the IPv4 address under the active adapter.

If scanning does not open the controller, paste the lobby's **Phone join URL** into Chrome or Safari, including its session parameter. Use the lobby's **Phone connection test** URL on the phone if it still fails. The test works without JavaScript and shows **Laptop reached** if the phone can reach the server. If it times out, check the host adapter IP and firewall. If the Wi-Fi isolates devices from one another, try the laptop hotspot and use its new QR. If the test works but joining fails, reopen the host lobby and use its current join URL.

- Connect the host and all phones to the same Wi-Fi or laptop hotspot. Use a network that allows devices to reach one another.
- Allow inbound TCP port **3000** on the host's Windows **Private** network profile. If you set `PORT`, allow that port instead.
- If autodetection cannot find the right address, set `MULTIPLAYER_PUBLIC_URL` to the reachable origin before starting the server. For example, in PowerShell use `$env:MULTIPLAYER_PUBLIC_URL = 'http://192.168.1.23:3000'`.
- Pilots scan the QR in Android Chrome or iOS Safari and enter unique nicknames. The countdown starts when all four are connected. Phones show the controller only and require no account, app install, or sensor permission.
- Keep the host browser and server running. Controller reconnects can reclaim the reserved slot for 30 seconds. **End session** closes the lobby or flight for everyone. **New Multiplayer** on the results screen clears the old session and creates a fresh QR.
- Restarting the server clears all sessions. Open a new lobby and have pilots scan its QR.

For development, build once with `npm run build` so the LAN server can serve the controller page. Run `npm run server` and `npm run dev` in separate terminals, then open the Vite address on the host. Vite proxies Socket.IO to port 3000 by default. The QR uses the LAN server port, even when the host opens the lobby in Vite. Set the same `PORT` in both terminals if the server runs on a different port. To serve the controller through Vite, run `npm run dev:lan`, opt in with `MULTIPLAYER_PUBLIC_URL` set to the phone-accessible Vite origin, and allow inbound TCP on its port.

## Multiplayer behavior and verification

The Node server owns membership and routing. The host runs one animation loop and one WebGL context with four scissor viewports. Each pilot owns their own route, inventory, enemies, score, and resources. The four pilots use identical tuning and start together. Random enemy, route bonus, and pickup outcomes can differ. Rounds end on health or fuel exhaustion, as in singleplayer.

Multiplayer results rank by score, then shorter elapsed time, then pilot number. The main menu also shows a shared LAN top 10 with both Singleplayer and Multiplayer scores, ranked by score and then shorter elapsed time.

The host creates `data/leaderboard.sqlite` automatically when you run `npm run server`. Copy that file with the server stopped to back up the scores. Set `LEADERBOARD_DB_PATH` before starting the server to use a different file. Restarting or resetting a session keeps the saved scores. A frontend-only Singleplayer run uses browser IndexedDB and shows a browser-only leaderboard. Existing browser scores are kept there and are not imported automatically into SQLite.

Implementation verification used `npm test`, `npm run build`, and the desktop Chrome singleplayer menu-to-results smoke check after each of the seven stages. The browser smoke check exercises steering, mouse aim/fire, fuel exhaustion, nickname save, results, and restart. The automated suite covers route bonuses, inventory effects, and other singleplayer mechanics.

On a Windows development PC, the built app served the actual Wi-Fi join URL and ran four desktop Chrome controller pages with zero phone-side canvases. The split-screen browser check at 1440×900 verified all four scissor regions, resize, independent finishes, ranking, and QR reset. At a multiplayer pixel ratio of 1, 260 sampled frames on Intel Iris Xe averaged 60 FPS, with a worst frame of 20 ms. This was a short desktop sample. Physical-device compatibility, five-minute booth performance, and long-run memory behavior remain to be verified.

Before operating the booth, run this physical-device checklist:

1. On the booth laptop, turn off internet access while keeping the local Wi-Fi or hotspot active. Scan the actual QR from Android Chrome and iOS Safari, join with four phones, and confirm a fifth phone is rejected.
2. On both mobile browsers, try diagonals and hold fire while steering. Release one control at a time. Background the controller, lock the phone, and switch Wi-Fi off while holding fire. Verify the pilot neutralizes, then reconnect within 30 seconds and verify the same slot resumes with neutral controls.
3. Disconnect a pilot during countdown and verify it restarts only after four devices reconnect. Test host cancel and server restart. Confirm the old QR cannot join a reset or restarted session.
4. At the booth resolution, run four active views for five minutes and check Chrome DevTools for sustained 30 FPS or better, frame-time spikes, and memory growth across consecutive sessions. Record the device, resolution, frame statistics, and memory before and after. The multiplayer pixel ratio is 1.
