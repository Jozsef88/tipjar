export function createRoseTracker(onRose, log = console.error, now = Date.now) {
  const groups = new Map();
  return (event) => {
    const time = now();
    for (const [key, value] of groups) if (time - value.time > 600000) groups.delete(key);
    const repeat = event.repeatCount;
    if (!Number.isSafeInteger(repeat) || repeat < 1) {
      log('Érvénytelen rózsasorozat:', repeat);
      return;
    }
    const group = event.groupId && String(event.groupId) !== '0' ? String(event.groupId) : '';
    if (!group) {
      log('A rózsa sorozatazonosítója hiányzik; az esemény ismétlődhet.');
      onRose(repeat);
      return;
    }
    const sender = event.user?.id || event.user?.displayId || '';
    const key = `${sender}:${group}`;
    const previous = groups.get(key);
    if (previous?.done) return;
    const delta = Math.max(0, repeat - (previous?.count || 0));
    groups.set(key, { count: Math.max(repeat, previous?.count || 0), time,
      done: event.repeatEnd === 1 || event.repeatEnd === true });
    if (delta) onRose(delta);
  };
}
