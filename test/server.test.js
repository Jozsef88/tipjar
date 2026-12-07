import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import { WebSocket } from 'ws';

test('viewer receives gifts, reconnects without loss, and camera can start after viewer', async (t) => {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, TIPJAR_PORT: String(port), TIPJAR_MOCK_MODE: '1', TIPJAR_TLS_KEY: '', TIPJAR_TLS_CERT: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill());
  const token = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start')), 10000);
    child.stdout.on('data', (data) => {
      const match = data.toString().match(/localhost:\d+\/#([A-Za-z0-9_-]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    child.once('exit', (code) => reject(new Error(`Server exited: ${code}`)));
  });
  const open = async (role, last = 0, takeover = false) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket?role=${role}&token=${token}&last=${last}&takeover=${takeover ? 1 : 0}`);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data)));
    await once(ws, 'open');
    t.after(() => ws.terminate());
    return { ws, messages };
  };
  const waitFor = async (messages, predicate) => {
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      const found = messages.find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Missing message: ${JSON.stringify(messages)}`);
  };
  const viewer = await open('viewer');
  const camera = await open('camera');
  await waitFor(camera.messages, (item) => item.type === 'peer-ready');
  const competingCamera = await open('camera');
  const [rejection] = await once(competingCamera.ws, 'close');
  assert.equal(rejection, 4009);
  assert.equal(camera.ws.readyState, WebSocket.OPEN);
  camera.messages.length = 0;
  camera.ws.send(JSON.stringify({ type: 'camera-started' }));
  await waitFor(camera.messages, (item) => item.type === 'peer-ready');
  const control = await open('control');
  control.ws.send(JSON.stringify({ type: 'test', count: 10 }));
  const first = await waitFor(viewer.messages, (item) => item.type === 'gift');
  assert.equal(first.count, 10);
  assert.match(first.image, /^eba3a9/);
  const sent = await waitFor(control.messages, (item) => item.type === 'diagnostic' && item.message.includes('Teszt ajándék #1'));
  assert.match(sent.message, /megjelenítő csatlakozik/);
  viewer.ws.send(JSON.stringify({ type: 'gift-received', id: first.id }));
  await waitFor(control.messages, (item) => item.type === 'diagnostic' && item.message.includes('átvette az ajándékot: #1'));
  viewer.ws.close();
  await once(viewer.ws, 'close');
  control.ws.send(JSON.stringify({ type: 'test', count: 1 }));
  await new Promise((resolve) => setTimeout(resolve, 100));
  const resumed = await open('viewer', first.id);
  const second = await waitFor(resumed.messages, (item) => item.type === 'gift');
  assert.equal(second.id, first.id + 1);
  assert.equal(second.count, 1);
  control.ws.send(JSON.stringify({ type: 'test-variety' }));
  await waitFor(resumed.messages, (item) => item.type === 'gift' && item.id === second.id + 250);
  const variety = resumed.messages.filter((item) => item.type === 'gift' && item.id > second.id);
  assert.equal(variety.length, 250);
  assert.equal(new Set(variety.map((item) => item.image)).size, 250);
  assert.ok(variety.every((item) => item.count === 1 && item.image));
  const cameraClosed = once(camera.ws, 'close');
  const replacement = await open('camera', 0, true);
  const [code] = await cameraClosed;
  assert.equal(code, 4009);
  assert.equal(replacement.ws.readyState, WebSocket.OPEN);
});
