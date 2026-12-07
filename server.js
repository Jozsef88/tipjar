import http from 'node:http';
import https from 'node:https';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { TikTokLiveConnection, WebcastEvent, ControlEvent, SignatureRateLimitError } from 'tiktok-live-connector';
import { createGiftTracker, findGiftImage } from './gift-tracker.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.TIPJAR_PORT || 3000);
const username = (process.env.TIPJAR_USERNAME ?? 'jozsefsido553').trim();
const mock = process.env.TIPJAR_MOCK_MODE === '1';
const keyPath = process.env.TIPJAR_TLS_KEY;
const certPath = process.env.TIPJAR_TLS_CERT;
if (!Number.isInteger(port) || port < 1 || port > 65535 || Boolean(keyPath) !== Boolean(certPath) || (!mock && !username)) {
  throw new Error('Érvénytelen port, hiányzó TLS-kulcs/tanúsítvány vagy TikTok-felhasználónév.');
}
const token = randomBytes(24).toString('base64url');
const files = new Map();
const giftImages = [];
for (const name of await readdir(join(root, 'gifts'))) {
  if (!/^[a-f0-9]{32}(?:\.png)?~tplv-obj\.webp$/i.test(name)) continue;
  files.set(name, name);
  files.set(name.slice(0, 32).toLowerCase(), name);
  giftImages.push(name);
}
const staticFiles = new Map([
  ['/', ['public\\index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public\\app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['public\\style.css', 'text/css; charset=utf-8']],
  ['/matter.js', ['node_modules\\matter-js\\build\\matter.min.js', 'text/javascript; charset=utf-8']]
]);
const handler = async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  let entry = staticFiles.get(pathname);
  if (pathname.startsWith('/gifts/')) {
    const name = pathname.slice('/gifts/'.length);
    if (files.has(name)) entry = [join('gifts', name), 'image/webp'];
  }
  if (req.method !== 'GET' || !entry) {
    res.writeHead(404).end('Nem található');
    return;
  }
  try {
    const data = await readFile(join(root, entry[0]));
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': pathname.startsWith('/gifts/') ? 'public, max-age=3600' : 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch (error) {
    console.error('Fájlolvasási hiba:', error);
    res.writeHead(500).end('A fájl nem olvasható.');
  }
};
const server = keyPath
  ? https.createServer({ key: await readFile(keyPath), cert: await readFile(certPath) }, handler)
  : http.createServer(handler);
const sockets = new WebSocketServer({ server, maxPayload: 65536 });
const peers = new Map();
const history = [];
let status = mock ? 'Tesztmód: a TikTok nincs csatlakoztatva.' : 'Csatlakozás a TikTokhoz…';
function send(socket, value) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
}
function setStatus(message) {
  status = message;
  console.log(message);
  for (const socket of sockets.clients) send(socket, { type: 'status', message });
}
function diagnostic(message) {
  console.log(message);
  for (const socket of sockets.clients) {
    if (socket.tipjarRole === 'control') send(socket, { type: 'diagnostic', message });
  }
}
function gift(event, count, source = 'TikTok') {
  const image = findGiftImage(event, files);
  const item = { type: 'gift', id: history.length + 1, giftId: String(event.giftId), name: event.gift?.name || `Gift ${event.giftId}`, image, count };
  if (!image) console.error(`Nincs helyi ikon ehhez az ajándékhoz: ${item.name} (${item.giftId}).`);
  history.push(item);
  diagnostic(`${source} ajándék #${item.id}: ${item.name} (${item.giftId}), ${count} db; megjelenítő ${peers.get('viewer')?.readyState === WebSocket.OPEN ? 'csatlakozik' : 'nem csatlakozik'}.`);
  send(peers.get('viewer'), item);
}
const receiveGift = createGiftTracker(gift);
sockets.on('connection', (socket, req) => {
  const url = new URL(req.url, 'http://localhost');
  const role = url.searchParams.get('role');
  if (url.pathname !== '/socket' || url.searchParams.get('token') !== token || !['camera', 'viewer', 'control'].includes(role)) {
    socket.close(1008, 'Hozzáférés megtagadva');
    return;
  }
  socket.tipjarRole = role;
  if (role !== 'control') {
    const old = peers.get(role);
    if (old && old.readyState === WebSocket.OPEN) {
      if (url.searchParams.get('takeover') !== '1') {
        socket.close(4009, 'Ez a szerep már használatban van');
        return;
      }
      old.close(4009, 'Egy másik eszköz átvette ezt a szerepet');
    }
    peers.set(role, socket);
  }
  send(socket, { type: 'status', message: status });
  if (role === 'viewer') {
    const last = Number(url.searchParams.get('last') || 0);
    for (const item of history) if (item.id > last) send(socket, item);
  }
  if (role !== 'control' && peers.get('camera') && peers.get('viewer')) {
    send(peers.get('camera'), { type: 'peer-ready' });
  }
  socket.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { socket.close(1003, 'Hibás üzenet'); return; }
    if (role === 'camera' && message.type === 'camera-started' && peers.get('viewer')) {
      send(socket, { type: 'peer-ready' });
    } else if (role === 'viewer' && peers.get('viewer') === socket && message.type === 'gift-received' &&
      Number.isSafeInteger(message.id) && message.id > 0 && message.id <= history.length) {
      diagnostic(`A megjelenítő átvette az ajándékot: #${message.id}.`);
    } else if (role === 'control' && message.type === 'test' && Number.isSafeInteger(message.count) && message.count >= 1 && message.count <= 100) {
      gift({ giftId: '5655', gift: { name: 'Rose' } }, message.count, 'Teszt');
    } else if (role === 'control' && message.type === 'test-variety') {
      if (!giftImages.length) {
        send(socket, { type: 'status', message: 'A változatos teszthez nincs ajándékkép a gifts mappában.' });
        return;
      }
      for (let i = 0; i < 250; i++) {
        const name = giftImages[Math.floor(i * giftImages.length / 250)];
        gift({ giftId: String(100000 + i), gift: { name: 'Tesztajándék', image: { uri: name } } }, 1, 'Teszt');
      }
    } else if (role !== 'control' && ['offer', 'answer', 'candidate'].includes(message.type)) {
      send(peers.get(role === 'camera' ? 'viewer' : 'camera'), message);
    }
  });
  socket.on('close', () => {
    if (peers.get(role) === socket) {
      peers.delete(role);
      send(peers.get(role === 'camera' ? 'viewer' : 'camera'), { type: 'peer-left' });
    }
  });
  socket.on('error', (error) => console.error('WebSocket hiba:', error.message));
});

server.listen(port, '0.0.0.0', () => {
  const protocol = keyPath ? 'https' : 'http';
  const addresses = Object.values(networkInterfaces()).flat().filter((item) => item?.family === 'IPv4' && !item.internal);
  console.log(`Vezérlő: ${protocol}://localhost:${port}/#${token}`);
  for (const item of addresses) console.log(`Telefonok: ${protocol}://${item.address}:${port}/#${token}`);
  if (!keyPath) console.warn('HTTP tesztmód: telefonos kamerához HTTPS szükséges.');
});

if (!mock) {
  const connection = new TikTokLiveConnection(username, { processInitialData: false });
  let retry;
  let connecting = false;
  function schedule(delay = 30000) {
    if (retry) return;
    setStatus(`TikTok kapcsolat megszakadt; újrapróbálás ${Math.ceil(delay / 1000)} másodperc múlva.`);
    retry = setTimeout(() => { retry = undefined; void connect(); }, delay);
  }
  async function connect() {
    if (connecting) return;
    connecting = true;
    setStatus('Csatlakozás a TikTok LIVE-hoz…');
    try {
      await connection.connect();
      clearTimeout(retry);
      retry = undefined;
      setStatus(`TikTok LIVE csatlakoztatva: @${username.replace(/^@/, '')}`);
    } catch (error) {
      console.error('TikTok kapcsolódási hiba:', error);
      const delay = error instanceof SignatureRateLimitError
        ? Math.min(2147483647, Math.max(30000, (Number.isFinite(error.retryAfter) ? error.retryAfter : 0) + 1000,
          (Number.isFinite(error.resetTime) ? error.resetTime - Date.now() : 0) + 1000)) : 30000;
      schedule(delay);
    } finally { connecting = false; }
  }
  connection.on(ControlEvent.ERROR, ({ info, exception }) => console.error('TikTok hiba:', info, exception));
  connection.on(ControlEvent.DISCONNECTED, () => schedule());
  connection.on(WebcastEvent.STREAM_END, () => schedule());
  connection.on(WebcastEvent.GIFT, receiveGift);
  void connect();
}
