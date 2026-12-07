import { createPlayer } from './player.js';
import { createSounds } from './sound.js';

const animation = document.querySelector('#animation');
const loading = document.querySelector('#loading');
const connection = document.querySelector('#connection');
const details = document.querySelector('#details');
const error = document.querySelector('#error');
const test = document.querySelector('#test');
const audioUnlock = document.querySelector('#audio-unlock');
if (new URLSearchParams(location.search).has('stream') ||
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  document.body.classList.add('stream');
}

let player;
let durations;
let waitingRoseAt;
let displayedName;
let eatingPreparation;
const cache = new Map();
function showError(message) {
  error.textContent = message;
  console.error(message);
}
let soundError = false;
const sounds = createSounds({
  onBlocked() {
    if (!soundError) {
      audioUnlock.textContent = 'Hang engedélyezése';
      audioUnlock.hidden = false;
    }
  },
  onReady() { if (!soundError) audioUnlock.hidden = true; },
  onError(message) {
    soundError = true;
    showError(message);
    audioUnlock.textContent = `Hanghiba: ${message}`;
    audioUnlock.hidden = false;
  }
});
audioUnlock.addEventListener('click', () => { void sounds.unlock(); });
function load(name) {
  if (!cache.has(name)) {
    const request = fetch(`/animations/${name}.gif`).then((response) => {
      if (!response.ok) throw new Error(`${name}.gif: HTTP ${response.status}`);
      return response.blob();
    });
    cache.set(name, request);
    request.catch(() => cache.delete(name));
    while (cache.size > 4) cache.delete(cache.keys().next().value);
  }
  return cache.get(name);
}
function refreshDetails() {
  if (player) details.textContent = player.current;
}
function releaseEating() {
  const preparation = eatingPreparation;
  eatingPreparation = undefined;
  if (preparation) {
    void preparation.promise.then((frames) => frames.forEach((frame) => frame.close()))
      .catch((failure) => console.error('Az evés animációjának felszabadítása sikertelen:', failure));
  }
}
function prepareEating(name) {
  if (eatingPreparation?.name === name) return eatingPreparation.promise;
  releaseEating();
  const preparation = { name };
  preparation.promise = (async () => {
    if (typeof ImageDecoder !== 'function' || !(await ImageDecoder.isTypeSupported('image/gif'))) {
      throw new Error('Az oda-vissza lejátszáshoz GIF-dekódolást támogató Chromium böngésző szükséges.');
    }
    const data = await (await load(name)).arrayBuffer();
    const decoder = new ImageDecoder({ data, type: 'image/gif' });
    const frames = [];
    try {
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount;
      if (!Number.isInteger(count) || count < 2) throw new Error(`${name}: túl kevés képkocka.`);
      for (let i = 0; i < count; i++) {
        const { image } = await decoder.decode({ frameIndex: i });
        if (!image.duration || image.duration < 1) {
          image.close();
          throw new Error(`${name}: hiányzó képkockaidő.`);
        }
        frames.push(image);
      }
      return frames;
    } catch (failure) {
      frames.forEach((frame) => frame.close());
      throw failure;
    } finally {
      decoder.close();
    }
  })();
  eatingPreparation = preparation;
  return preparation.promise;
}
function mountVisual(element, name) {
  const previous = animation.lastElementChild;
  const longFade = previous && /\.feeding\.0[123]$/.test(displayedName) && name === '000';
  if (previous) {
    element.classList.add('fade-in');
    if (longFade) element.classList.add('long');
    animation.append(element);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => element.classList.add('visible'));
    });
    element.addEventListener('transitionend', () => previous.remove(), { once: true });
  } else {
    animation.replaceChildren(element);
  }
  displayedName = name;
  sounds.animation(name, durations[name], player.feedingPending);
  loading.hidden = true;
  refreshDetails();
  for (const candidate of player.candidates()) {
    if (candidate.endsWith('.feeding.02')) {
      void prepareEating(candidate).catch((failure) => console.error('Az evés előkészítése sikertelen:', failure));
    } else {
      void load(candidate).catch((failure) => console.error('Előtöltési hiba:', failure));
    }
  }
}
async function playEating(name) {
  const frames = await prepareEating(name);
  const canvas = document.createElement('canvas');
  canvas.width = frames[0].displayWidth;
  canvas.height = frames[0].displayHeight;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Pimpi cica');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A böngésző nem tudja megjeleníteni az evés animációját.');
  let index = 0;
  let direction = 1;
  function draw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(frames[index], 0, 0);
    canvas.dataset.frame = String(index);
    canvas.dataset.direction = direction === 1 ? 'forward' : 'reverse';
  }
  draw();
  mountVisual(canvas, name);
  let deadline = performance.now() + frames[index].duration / 1000;
  function tick(now) {
    if (now < deadline) { requestAnimationFrame(tick); return; }
    try {
      const next = index + direction;
      if (next >= 0 && next < frames.length) {
        index = next;
      } else {
        const nextName = player.advance();
        refreshDetails();
        if (nextName === `${name}.reverse`) {
          direction = -1;
          index = frames.length - 2;
        } else if (nextName === name) {
          direction = 1;
          index = 1;
        } else {
          releaseEating();
          void play(nextName);
          return;
        }
      }
      draw();
      const delay = frames[index].duration / 1000;
      deadline = Math.max(deadline + delay, now + delay / 2);
      requestAnimationFrame(tick);
    } catch (failure) {
      releaseEating();
      sounds.stop();
      loading.hidden = false;
      loading.textContent = 'Az animáció leállt.';
      showError(`Lejátszási hiba: ${failure.message}`);
    }
  }
  requestAnimationFrame(tick);
}
async function play(name) {
  try {
    if (name.endsWith('.feeding.02')) {
      await playEating(name);
      return;
    }
    const blob = await load(name);
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.alt = 'Pimpi cica';
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error(`${name}.gif nem jeleníthető meg.`));
      image.src = url;
    }).catch((failure) => { URL.revokeObjectURL(url); throw failure; });
    mountVisual(image, name);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      try {
        void play(player.advance());
      } catch (failure) {
        sounds.stop();
        loading.hidden = false;
        loading.textContent = 'Az animáció leállt.';
        showError(`Lejátszási hiba: ${failure.message}`);
      }
    }, durations[name]);
  } catch (failure) {
    if (name.endsWith('.feeding.02')) releaseEating();
    sounds.stop();
    loading.hidden = false;
    loading.textContent = `Az animáció betöltése nem sikerült: ${failure.message}`;
    showError(`Lejátszási hiba: ${failure.message} Frissítsd az oldalt.`);
  }
}
const events = new EventSource('/events');
events.addEventListener('status', (event) => {
  connection.textContent = JSON.parse(event.data).message;
});
events.addEventListener('rose', (event) => {
  const { count } = JSON.parse(event.data);
  try {
    const receivedAt = performance.now();
    if (player) player.addRoses(count, receivedAt);
    else {
      if (!Number.isSafeInteger(count) || count < 1) {
        throw new Error('Érvénytelen rózsaszám.');
      }
      waitingRoseAt = receivedAt;
    }
    sounds.rose();
    refreshDetails();
  } catch (failure) { showError(failure.message); }
});
events.onerror = () => { connection.textContent = 'A helyi szerver kapcsolata megszakadt; újracsatlakozás…'; };
test.addEventListener('click', async () => {
  try {
    const response = await fetch('/test-rose', { method: 'POST' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (failure) { showError(`A teszt nem sikerült: ${failure.message}`); }
});

try {
  const response = await fetch('/animations.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  durations = await response.json();
  player = createPlayer(Object.keys(durations));
  if (waitingRoseAt !== undefined) player.addRoses(1, waitingRoseAt);
  void play(player.current);
} catch (failure) {
  loading.textContent = 'Az animációk listája nem tölthető be.';
  showError(`Indítási hiba: ${failure.message}`);
}
