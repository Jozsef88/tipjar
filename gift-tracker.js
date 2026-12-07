export function createGiftTracker(onGift, log = console.error, now = Date.now) {
  const groups = new Map();
  return (event) => {
    const id = String(event.giftId ?? '');
    const count = event.repeatCount;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(count) || count < 1) {
      log('Érvénytelen ajándékesemény:', id, count);
      return;
    }
    const group = String(event.groupId ?? '');
    const sender = String(event.user?.id ?? event.user?.displayId ?? '');
    if (!group || group === '0') {
      log(`Az ajándék sorozatazonosítója hiányzik (${id}); ismétlődés lehetséges.`);
      onGift(event, count);
      return;
    }
    const time = now();
    for (const [key, value] of groups) if (time - value.time > 600000) groups.delete(key);
    const key = `${sender}:${id}:${group}`;
    const previous = groups.get(key);
    if (previous?.done) return;
    const delta = Math.max(0, count - (previous?.count ?? 0));
    groups.set(key, {
      count: Math.max(count, previous?.count ?? 0),
      done: event.repeatEnd === 1 || event.repeatEnd === true,
      time
    });
    if (delta) onGift(event, delta);
  };
}

export function findGiftImage(event, files) {
  const images = [event.gift?.image, event.gift?.icon, event.gift?.previewImage];
  const candidates = images.flatMap((image) => [image?.uri, ...(image?.urlList ?? [])])
    .filter((value) => typeof value === 'string');
  for (const candidate of candidates) {
    const name = candidate.split(/[/?#]/).pop();
    if (files.has(name)) return name;
    const hash = candidate.match(/[a-f0-9]{32}/i)?.[0]?.toLowerCase();
    if (hash && files.has(hash)) return files.get(hash);
  }
  if (String(event.giftId) === '5655' && files.has('eba3a9bb85c33e017f3648eaf88d7189')) {
    return files.get('eba3a9bb85c33e017f3648eaf88d7189');
  }
  return null;
}
