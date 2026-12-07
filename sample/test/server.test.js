import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';

test('az alagút válasza lezárul, és az újrakapcsolódás közbeni rózsa nem vész el', async (t) => {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));

  const server = spawn(process.execPath, ['server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PIMPI_MOCK_MODE: '1', PIMPI_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A tesztszerver nem indult el.')), 10000);
    server.stdout.on('data', (data) => {
      if (data.toString().includes('Cicajáték:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error(`A tesztszerver leállt: ${code}`)));
  });

  const page = await (await fetch(`http://127.0.0.1:${port}/?stream`)).text();
  const stage = page.match(/<main class="stage">([\s\S]*?)<\/main>/);
  assert.ok(stage);
  assert.doesNotMatch(stage[1], /gift-card|rose\.webp|rózsa|etetés|ajándék/i);
  assert.match(page, /id="test"/);

  function remoteEvents(lastId) {
    return new Promise((resolve, reject) => {
      const headers = { Host: 'tunnel.example' };
      if (lastId !== undefined) headers['Last-Event-ID'] = String(lastId);
      const request = http.get({ host: '127.0.0.1', port, path: '/events', headers }, (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { body += chunk; });
        response.on('end', () => resolve(body));
      });
      request.setTimeout(3000, () => request.destroy(new Error('Az eseményválasz nem zárult le.')));
      request.on('error', reject);
    });
  }
  async function sendRose() {
    const response = await fetch(`http://127.0.0.1:${port}/test-rose`, {
      method: 'POST', headers: { Origin: `http://127.0.0.1:${port}` }
    });
    assert.equal(response.status, 204);
  }

  const initial = await remoteEvents();
  assert.match(initial, /retry: 100\nid: 0\nevent: status/);
  await sendRose();
  const replay = await remoteEvents(0);
  assert.match(replay, /id: 1\nevent: rose\ndata: \{"count":1\}/);
  const pending = remoteEvents(1);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await sendRose();
  const delivered = await pending;
  assert.match(delivered, /id: 2\nevent: rose/);
  await sendRose();
  const next = await remoteEvents(2);
  assert.match(next, /id: 3\nevent: rose/);
});
