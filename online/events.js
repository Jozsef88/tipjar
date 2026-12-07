export function readEulerEvents(raw) {
  if (typeof raw !== 'string') throw new Error('Az Euler üzenete nem JSON szöveg.');
  const payload = JSON.parse(raw);
  const events = Array.isArray(payload?.messages) ? payload.messages : [payload];
  if (!events.every((event) => event && typeof event.type === 'string')) {
    throw new Error('Ismeretlen Euler üzenetformátum.');
  }
  return events;
}
