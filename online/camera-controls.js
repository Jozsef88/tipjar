export function createCameraControls(setPosition) {
  let position = 0;
  return (message) => {
    if (typeof message?.content !== 'string') return;
    const command = message.content.trim().toUpperCase();
    if (command !== 'J' && command !== 'B') return;
    const next = Math.max(-5, Math.min(5, position + (command === 'J' ? 2 : -2)));
    if (next === position) return;
    position = next;
    setPosition(position / 5);
  };
}
