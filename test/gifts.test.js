import test from 'node:test';
import assert from 'node:assert/strict';
import { createGiftTracker, findGiftImage } from '../gift-tracker.js';

test('gift streaks count only new gifts, including a repeated final event', () => {
  const received = [];
  const tracker = createGiftTracker((event, count) => received.push([event.giftId, count]), assert.fail);
  const event = { giftId: '5655', user: { id: '42' }, groupId: '7' };
  for (const [repeatCount, repeatEnd] of [[1, 0], [3, 0], [3, 1], [3, 1]]) {
    tracker({ ...event, repeatCount, repeatEnd });
  }
  assert.deepEqual(received, [['5655', 1], ['5655', 2]]);
});

test('different gifts and senders do not share streaks; missing groups are reported', () => {
  const received = [];
  const warnings = [];
  const tracker = createGiftTracker((event, count) => received.push(count), (...args) => warnings.push(args));
  tracker({ giftId: '1', groupId: '2', user: { id: 'a' }, repeatCount: 1 });
  tracker({ giftId: '2', groupId: '2', user: { id: 'a' }, repeatCount: 2 });
  tracker({ giftId: '1', groupId: '2', user: { id: 'b' }, repeatCount: 3 });
  tracker({ giftId: '1', groupId: '0', repeatCount: 1 });
  tracker({ giftId: '1', groupId: '3', repeatCount: 0 });
  assert.deepEqual(received, [1, 2, 3, 1]);
  assert.equal(warnings.length, 2);
});

test('gift image is matched using the TikTok image URI or URL, with known rose fallback', () => {
  const hash = '00063dbbcc2af199b51d388ae5e2c099';
  const name = `${hash}.png~tplv-obj.webp`;
  const rose = 'eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp';
  const files = new Map([[hash, name], ['eba3a9bb85c33e017f3648eaf88d7189', rose]]);
  assert.equal(findGiftImage({ giftId: '1', gift: { image: { uri: `image/${hash}.png` } } }, files), name);
  assert.equal(findGiftImage({ giftId: '5655' }, files), rose);
  assert.equal(findGiftImage({ giftId: '2' }, files), null);
});
