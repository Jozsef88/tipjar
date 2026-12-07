import test from 'node:test';
import assert from 'node:assert/strict';
import { createSounds } from '../public/sound.js';

function setup(values = [0.9]) {
  let time = 0;
  let nextId = 0;
  const pending = new Map();
  const tracks = new Map();
  const notices = [];
  const timers = {
    setTimeout(callback, delay) {
      const id = ++nextId;
      pending.set(id, { callback, at: time + delay });
      return id;
    },
    clearTimeout(id) { pending.delete(id); }
  };
  function advance(ms) {
    const end = time + ms;
    while (true) {
      const next = [...pending.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      time = next[1].at;
      pending.delete(next[0]);
      next[1].callback();
    }
    time = end;
  }
  function audioFactory(url) {
    const track = {
      paused: true, currentTime: 0, plays: 0,
      addEventListener() {},
      pause() { this.paused = true; },
      play() {
        this.plays++;
        if (this.failure) return Promise.reject(this.failure);
        this.paused = false;
        return Promise.resolve();
      }
    };
    if (!tracks.has(url)) tracks.set(url, track);
    return track;
  }
  const sounds = createSounds({
    timers, audioFactory, random: () => values.shift() ?? 0.9,
    onBlocked: () => notices.push('blocked'),
    onReady: () => notices.push('ready'),
    onError: (message) => notices.push(message)
  });
  return { sounds, advance, tracks, notices };
}

test('a dorombolás 20%-os döntéshez kötött, rózsa és más tevékenység leállítja', () => {
  const { sounds, advance, tracks } = setup([0.19, 0, 0.2, 0.01, 0, 0.01, 0]);
  const purr = tracks.get('/sounds/purr.mp3');
  sounds.animation('000', 2850, false);
  advance(142);
  assert.equal(purr.plays, 0);
  advance(1);
  assert.equal(purr.plays, 1);
  sounds.rose();
  assert.equal(purr.paused, true);
  sounds.animation('v1.001', 2850, false);
  advance(2850);
  assert.equal(purr.plays, 1);
  sounds.animation('000', 2850, true);
  advance(2850);
  assert.equal(purr.plays, 1);
  sounds.animation('v2.001', 2850, false);
  sounds.rose();
  advance(2850);
  assert.equal(purr.plays, 1);
  sounds.animation('v2.002', 2850, false);
  sounds.animation('v2.002.other.01', 2850, false);
  advance(2850);
  assert.equal(purr.plays, 1);
});

test('a nyávogás csak a megfelelő GIF szájmozgásakor szól', () => {
  const { sounds, advance, tracks } = setup();
  const meow = tracks.get('/sounds/meow.mp3');
  sounds.animation('v1.003', 2850, false);
  advance(1449);
  assert.equal(meow.plays, 0);
  advance(1);
  assert.equal(meow.plays, 1);
  assert.equal(meow.paused, false);
  advance(850);
  assert.equal(meow.paused, true);
  sounds.animation('v1.003', 2850, false);
  sounds.animation('v1.004', 2850, false);
  advance(2850);
  assert.equal(meow.plays, 1);
});

test('az evés hangja a tálhoz éréstől a tál elhagyásáig megszakítás nélkül szól', () => {
  const { sounds, advance, tracks } = setup();
  const eating = tracks.get('/sounds/eating.mp3');
  sounds.animation('000.feeding.01', 2850, false);
  advance(2199);
  assert.equal(eating.plays, 0);
  advance(1);
  assert.equal(eating.plays, 1);
  sounds.animation('000.feeding.02', 2850, false);
  assert.equal(eating.plays, 1);
  assert.equal(eating.paused, false);
  advance(10000);
  assert.equal(eating.paused, false);
  sounds.animation('000.feeding.03', 2850, false);
  advance(649);
  assert.equal(eating.paused, false);
  advance(1);
  assert.equal(eating.paused, true);
});

test('az autoplay tiltása látható, feloldása után az aktuális evéshang folytatódik', async () => {
  const { sounds, advance, tracks, notices } = setup();
  const eating = tracks.get('/sounds/eating.mp3');
  eating.failure = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
  sounds.animation('000.feeding.01', 2850, false);
  advance(2200);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(notices, ['blocked']);
  eating.failure = null;
  await sounds.unlock();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(eating.paused, false);
  assert.equal(eating.plays, 2);
  assert.ok(notices.includes('ready'));
});

test('egy időközben leállított hang késői hibája nem kér felesleges engedélyt', async () => {
  const { sounds, advance, tracks, notices } = setup([0, 0]);
  const purr = tracks.get('/sounds/purr.mp3');
  purr.failure = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
  sounds.animation('000', 2850, false);
  advance(143);
  sounds.rose();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(notices, []);
});
