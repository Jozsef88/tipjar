import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../player.js';
import { createRoseTracker } from '../rose.js';
import { createGiftTracker } from '../minta/pixel-events.js';
import { gifDuration, gifInfo, disableGifLoop } from '../gif.js';
import { readFile } from 'node:fs/promises';

const names = ['000', '000.feeding.01', '000.feeding.02',
  ...[7, 8, 8].flatMap((count, i) => Array.from({ length: count }, (_, n) =>
    `v${i + 1}.${String(n + 1).padStart(3, '0')}`)),
  'v1.001.feeding.01', 'v1.001.feeding.02'];

test('az alapág végén 000 következik, és az ág újraválasztható', () => {
  const values = [0, 0.8];
  const player = createPlayer(names, () => values.shift());
  assert.equal(player.current, '000');
  for (let n = 1; n <= 7; n++) assert.equal(player.advance(), `v1.${String(n).padStart(3, '0')}`);
  assert.equal(player.advance(), '000');
  assert.equal(player.advance(), 'v3.001');
});

test('a sok egyszerre küldött rózsa három másodperc csend után csak egy evést indít', () => {
  let time = 0;
  const player = createPlayer([...names, 'v1.001.feeding.03'], () => 0, () => time);
  assert.equal(player.advance(), 'v1.001');
  player.addRoses(1000);
  assert.equal(player.advance(), 'v1.001.feeding.01');
  time = 2850;
  assert.equal(player.advance(), 'v1.001.feeding.02');
  time = 5700;
  assert.equal(player.advance(), 'v1.001.feeding.03');
  assert.equal(player.advance(), '000');
  assert.equal(player.advance(), 'v1.001');
});

test('hiányzó etetési ágnál 000 után indul a várakozó etetés', () => {
  let time = 0;
  const player = createPlayer(names, () => 0, () => time);
  for (let n = 0; n < 7; n++) player.advance();
  assert.equal(player.current, 'v1.007');
  player.addRoses(1);
  assert.equal(player.feedingPending, true);
  assert.equal(player.advance(), '000');
  assert.equal(player.feedingPending, true);
  assert.equal(player.advance(), '000.feeding.01');
  assert.equal(player.feedingPending, false);
  assert.equal(player.advance(), '000.feeding.02');
  time = 3000;
  assert.equal(player.advance(), '000');
});

test('a három másodperces határig ismétel, utána a harmadik GIF indul', () => {
  let time = 0;
  const player = createPlayer([...names, '000.feeding.03'], () => 0, () => time);
  player.addRoses(1);
  assert.equal(player.advance(), '000.feeding.01');
  assert.equal(player.advance(), '000.feeding.02');
  time = 2999;
  assert.equal(player.advance(), '000.feeding.02.reverse');
  assert.equal(player.advance(), '000.feeding.02');
  time = 3000;
  assert.equal(player.advance(), '000.feeding.03');
  assert.equal(player.advance(), '000');
});

test('új rózsa meghosszabbítja az evést, visszafelé megállva még előre is lefut', () => {
  let time = 0;
  const player = createPlayer([...names, '000.feeding.03'], () => 0, () => time);
  player.addRoses(1);
  assert.equal(player.advance(), '000.feeding.01');
  assert.equal(player.advance(), '000.feeding.02');
  time = 2500;
  assert.equal(player.advance(), '000.feeding.02.reverse');
  time = 4000;
  player.addRoses(1);
  time = 6000;
  assert.equal(player.advance(), '000.feeding.02');
  assert.equal(player.advance(), '000.feeding.02.reverse');
  time = 8000;
  assert.equal(player.advance(), '000.feeding.02');
  assert.equal(player.advance(), '000.feeding.03');
  assert.equal(player.advance(), '000');
});

test('mindhárom alapág minden etethető szakaszán működik az oda-vissza evés', () => {
  for (const [branch, length] of [[1, 6], [2, 7], [3, 7]]) {
    for (let number = 1; number <= length; number++) {
      let time = 0;
      const base = `v${branch}.${String(number).padStart(3, '0')}`;
      const available = [...names, ...[1, 2, 3].map((n) => `${base}.feeding.0${n}`)];
      const player = createPlayer(available, () => (branch - 1) / 3, () => time);
      for (let n = 0; n < number; n++) player.advance();
      assert.equal(player.current, base);
      player.addRoses(2);
      assert.equal(player.advance(), `${base}.feeding.01`);
      assert.equal(player.advance(), `${base}.feeding.02`);
      assert.equal(player.advance(), `${base}.feeding.02.reverse`);
      assert.equal(player.advance(), `${base}.feeding.02`);
      time = 3000;
      assert.equal(player.advance(), `${base}.feeding.03`);
      assert.equal(player.advance(), '000');
    }
  }
});

test('a visszatérés alatt érkező rózsa a 000 után indít új etetést', () => {
  let time = 0;
  const player = createPlayer([...names, '000.feeding.03'], () => 0, () => time);
  player.addRoses(1);
  assert.equal(player.advance(), '000.feeding.01');
  assert.equal(player.advance(), '000.feeding.02');
  time = 3000;
  assert.equal(player.advance(), '000.feeding.03');
  player.addRoses(1);
  time = 7000;
  assert.equal(player.advance(), '000');
  assert.equal(player.advance(), '000.feeding.01');
  assert.equal(player.advance(), '000.feeding.02');
  assert.equal(player.advance(), '000.feeding.03');
  assert.equal(player.advance(), '000');
});

test('a rózsasorozat ismétlődő és záró eseményei nem duplázódnak', () => {
  let roses = 0;
  const receive = createGiftTracker((_u, _v, _id, _event, delta) => { roses += delta; }, assert.fail,
    Date.now, () => undefined, (_u, _id, _event, delta) => { roses += delta; });
  const event = { giftId: 5655, gift: { type: 1, diamondCount: 1 }, user: { id: '1' }, groupId: '5' };
  for (const [repeatCount, repeatEnd] of [[1, 0], [3, 0], [3, 1], [3, 1]]) {
    receive({ ...event, repeatCount, repeatEnd });
  }
  assert.equal(roses, 3);
});

test('a rózsakezelés ajándékadatok nélkül is kiszűri a sorozat ismétléseit', () => {
  let roses = 0;
  const receive = createRoseTracker((delta) => { roses += delta; }, assert.fail);
  const event = { giftId: '5655', user: { id: '1' }, groupId: '5' };
  for (const [repeatCount, repeatEnd] of [[1, 0], [3, 0], [3, 1], [3, 1]]) {
    receive({ ...event, repeatCount, repeatEnd });
  }
  assert.equal(roses, 3);
});

test('a hiányos rózsaesemény is elindítja az etetést, az érvénytelen sorozatot naplózza', () => {
  const counts = [];
  const errors = [];
  const player = createPlayer(names, () => 0, () => 0);
  const receive = createRoseTracker((delta) => {
    counts.push(delta);
    player.addRoses(delta);
  }, (...args) => errors.push(args));
  receive({ giftId: '5655', groupId: '10', repeatCount: 1, repeatEnd: 0 });
  assert.equal(player.advance(), '000.feeding.01');
  receive({ giftId: '5655', groupId: '0', repeatCount: 1, repeatEnd: 1 });
  receive({ giftId: '5655', groupId: '11', repeatCount: 0, repeatEnd: 0 });
  assert.deepEqual(counts, [1, 1]);
  assert.equal(errors.length, 2);
});

test('a tényleges GIF időtartama és a hibás adat felismerhető', async () => {
  const gif = await readFile(new URL('../60fps/000.gif', import.meta.url));
  assert.equal(gifDuration(gif, '000.gif'), 2850);
  assert.throws(() => gifDuration(Buffer.from('not a gif'), 'bad.gif'), /Hibás GIF/);
});

test('a böngészőnek küldött GIF nem indul újra, az eredeti fájl változatlan', async () => {
  const original = await readFile(new URL('../60fps/000.gif', import.meta.url));
  assert.equal(gifInfo(original, '000.gif').loopLabels.length, 1);
  const once = disableGifLoop(original, '000.gif');
  assert.equal(gifInfo(once, '000.gif').loopLabels.length, 0);
  assert.equal(gifDuration(once, '000.gif'), gifDuration(original, '000.gif'));
  assert.equal(gifInfo(original, '000.gif').loopLabels.length, 1);
});
