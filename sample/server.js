import http from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { TikTokLiveConnection, WebcastEvent, ControlEvent, SignatureRateLimitError } from 'tiktok-live-connector';
import { createRoseTracker } from './rose.js';
import { gifDuration, disableGifLoop } from './gif.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const gifDir = join(root, '60fps');
const config = JSON.parse(await readFile(join(root, 'minta', 'config.json'), 'utf8'));
const username = process.env.PIMPI_TIKTOK_USERNAME ?? config.tiktokUsername;
const mock = process.env.PIMPI_MOCK_MODE === '1' || config.mockMode;
const port = Number(process.env.PIMPI_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535 || (!mock && !username?.trim())) {
  throw new Error('Hibás PIMPI_PORT vagy hiányzó TikTok-felhasználónév.');
}

const durations = {};
for (const name of await readdir(gifDir)) {
  if (!/^(?:000|v[123]\.\d{3})(?:\.feeding\.0[123])?\.gif$/.test(name)) continue;
  durations[name.slice(0, -4)] = gifDuration(await readFile(join(gifDir, name)), name);
}
for (const name of ['000', ...[7, 8, 8].flatMap((count, i) =>
  Array.from({ length: count }, (_, n) => `v${i + 1}.${String(n + 1).padStart(3, '0')}`))]) {
  if (!durations[name]) throw new Error(`Hiányzó alap animáció: ${name}.gif`);
}

const clients = new Set();
const eventHistory = [];
let eventId = 0;
let status = mock ? 'Tesztmód – TikTok nincs csatlakoztatva' : 'Csatlakozás a TikTok Live-hoz…';
function eventMessage(event) {
  return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
}
function broadcast(type, data) {
  const event = { id: ++eventId, type, data, time: Date.now() };
  eventHistory.push(event);
  while (eventHistory.length > 1000) eventHistory.shift();
  const message = eventMessage(event);
  for (const client of clients) {
    if (client.buffered) {
      clients.delete(client);
      clearInterval(client.heartbeat);
      client.response.end(`retry: 100\n${message}`);
    } else client.response.write(message);
  }
}
function setStatus(value) {
  status = value;
  console.log(value);
  broadcast('status', { message: value });
}
function addRoses(count) {
  console.log(`Rózsa érkezett: ${count}`);
  broadcast('rose', { count });
}

const receiveRose = createRoseTracker(addRoses);

function isDirectLocal(req) {
  const address = req.socket.remoteAddress;
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  return local && hosts.includes(req.headers.host) &&
    !['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'cf-connecting-ip', 'cf-ray']
      .some((header) => req.headers[header] !== undefined);
}
function isLocalRequest(req) {
  return isDirectLocal(req) && req.headers.origin === `http://${req.headers.host}`;
}

const staticFiles = new Map([
  ['/', ['public\\index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public\\app.js', 'text/javascript; charset=utf-8']],
  ['/sound.js', ['public\\sound.js', 'text/javascript; charset=utf-8']],
  ['/player.js', ['player.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['public\\style.css', 'text/css; charset=utf-8']],
  ['/sounds/meow.mp3', ['sounds\\meow.mp3', 'audio/mpeg']],
  ['/sounds/purr.mp3', ['sounds\\purr.mp3', 'audio/mpeg']],
  ['/sounds/eating.mp3', ['sounds\\eating.mp3', 'audio/mpeg']],
  ['/rose.webp', ['minta\\public\\gifts\\eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp', 'image/webp']]
]);
const server = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    const buffered = !isDirectLocal(req);
    const lastId = req.headers['last-event-id'];
    const validLastId = typeof lastId === 'string' && /^\d+$/.test(lastId) &&
      Number.isSafeInteger(Number(lastId)) && Number(lastId) <= eventId;
    if (buffered && validLastId) {
      const missed = eventHistory.filter((event) =>
        event.id > Number(lastId) && Date.now() - event.time < 10000);
      if (missed.length) {
        res.end(`retry: 100\n${missed.map(eventMessage).join('')}`);
        return;
      }
    } else {
      const initial = eventMessage({ id: eventId, type: 'status', data: { message: status } });
      if (buffered) {
        res.end(`retry: 100\n${initial}`);
        return;
      }
      res.write(initial);
    }
    const client = { response: res, buffered, heartbeat: undefined };
    clients.add(client);
    client.heartbeat = setInterval(() => {
      if (buffered) {
        clients.delete(client);
        clearInterval(client.heartbeat);
        res.end(': keepalive\n\n');
      } else res.write(': keepalive\n\n');
    }, 15000);
    req.on('close', () => {
      clearInterval(client.heartbeat);
      clients.delete(client);
    });
    return;
  }
  if (req.method === 'POST' && path === '/test-rose') {
    if (!isLocalRequest(req)) { res.writeHead(403).end('Tiltott'); return; }
    addRoses(1);
    res.writeHead(204).end();
    return;
  }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (path === '/animations.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(durations));
    return;
  }
  const gif = /^\/animations\/((?:000|v[123]\.\d{3})(?:\.feeding\.0[123])?)\.gif$/.exec(path);
  let file;
  let type;
  if (gif && durations[gif[1]]) {
    file = join(gifDir, `${gif[1]}.gif`);
    readFile(file).then((bytes) => {
      const singlePlayGif = disableGifLoop(bytes, `${gif[1]}.gif`);
      res.writeHead(200, {
        'Content-Type': 'image/gif',
        'Cache-Control': 'no-cache',
        'Content-Length': singlePlayGif.length,
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(singlePlayGif);
    }).catch((error) => {
      console.error('GIF-olvasási hiba:', file, error);
      if (!res.headersSent) res.writeHead(500);
      res.end('A GIF nem olvasható.');
    });
    return;
  } else if (staticFiles.has(path)) {
    const [relative, contentType] = staticFiles.get(path);
    file = join(root, relative);
    type = contentType;
  } else { res.writeHead(404).end('Nem található'); return; }
  const stream = createReadStream(file);
  stream.on('error', (error) => {
    console.error('Fájlolvasási hiba:', file, error);
    if (!res.headersSent) res.writeHead(500);
    res.destroy(error);
  });
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  stream.pipe(res);
});
server.listen(port, '127.0.0.1', () => console.log(`Cicajáték: http://127.0.0.1:${port}/`));

if (!mock) {
  const connection = new TikTokLiveConnection(username, { processInitialData: false });
  let retry;
  let connecting = false;
  function schedule(delay = 30000) {
    if (retry) return;
    setStatus(`TikTok nem kapcsolódik – újrapróbálás ${Math.ceil(delay / 1000)} másodperc múlva`);
    retry = setTimeout(() => { retry = undefined; void connect(); }, delay);
  }
  async function connect() {
    if (connecting) return;
    connecting = true;
    setStatus('Csatlakozás a TikTok Live-hoz…');
    try {
      await connection.connect();
      clearTimeout(retry);
      retry = undefined;
      setStatus(`TikTok Live csatlakoztatva: @${username.replace(/^@/, '')}`);
    } catch (error) {
      console.error('TikTok kapcsolódási hiba:', error);
      const delay = error instanceof SignatureRateLimitError
        ? Math.min(2147483647, Math.max(30000,
          (Number.isFinite(error.retryAfter) ? error.retryAfter : 0) + 1000,
          (Number.isFinite(error.resetTime) ? error.resetTime - Date.now() : 0) + 1000))
        : 30000;
      if (retry) { clearTimeout(retry); retry = undefined; }
      schedule(delay);
    } finally { connecting = false; }
  }
  connection.on(ControlEvent.ERROR, ({ info, exception }) => console.error('TikTok hiba:', info, exception));
  connection.on(ControlEvent.DISCONNECTED, (details) => { console.error('TikTok kapcsolat megszakadt:', details); schedule(); });
  connection.on(WebcastEvent.STREAM_END, () => { console.log('TikTok élő adás véget ért.'); schedule(); });
  connection.on(WebcastEvent.GIFT, (event) => {
    console.log('TikTok-ajándék érkezett, azonosító:', event.giftId);
    if (String(event.giftId) === '5655') receiveRose(event);
  });
  void connect();
}
