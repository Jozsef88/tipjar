export function gifInfo(buffer, name) {
  const fail = () => { throw new Error(`Hibás GIF: ${name}`); };
  if (buffer.length < 13 || !['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) fail();
  let position = 13;
  if (buffer[10] & 0x80) position += 3 * (1 << ((buffer[10] & 7) + 1));
  let delay = 0;
  let duration = 0;
  let frames = 0;
  const loopLabels = [];
  function skipBlocks() {
    while (true) {
      if (position >= buffer.length) fail();
      const size = buffer[position++];
      if (!size) break;
      position += size;
      if (position > buffer.length) fail();
    }
  }
  while (position < buffer.length) {
    const tag = buffer[position++];
    if (tag === 0x3b) {
      if (!frames || !duration) fail();
      return { duration, loopLabels };
    }
    if (tag === 0x21) {
      if (position >= buffer.length) fail();
      const label = buffer[position++];
      if (label === 0xff && position + 12 <= buffer.length && buffer[position] === 11 &&
          ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(buffer.toString('ascii', position + 1, position + 12))) {
        loopLabels.push(position - 1);
      }
      if (label === 0xf9) {
        if (position + 6 > buffer.length || buffer[position] !== 4 || buffer[position + 5] !== 0) fail();
        delay = buffer.readUInt16LE(position + 2) * 10;
        position += 6;
      } else skipBlocks();
    } else if (tag === 0x2c) {
      if (position + 9 > buffer.length) fail();
      const flags = buffer[position + 8];
      position += 9;
      if (flags & 0x80) position += 3 * (1 << ((flags & 7) + 1));
      if (position >= buffer.length) fail();
      position++;
      skipBlocks();
      duration += delay < 20 ? 100 : delay;
      delay = 0;
      frames++;
    } else fail();
  }
  fail();
}

export function gifDuration(buffer, name) {
  return gifInfo(buffer, name).duration;
}

export function disableGifLoop(buffer, name) {
  const { loopLabels } = gifInfo(buffer, name);
  const result = Buffer.from(buffer);
  for (const position of loopLabels) result[position] = 0xfe;
  return result;
}
