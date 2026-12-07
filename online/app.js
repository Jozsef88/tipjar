import { createGiftTracker, findGiftImage } from './gift-tracker.js';
import { readEulerEvents } from './events.js';
import { startWebcam } from './webcam.js';
import { createCameraControls } from './camera-controls.js';
import { startCameraView } from './camera-view.js';

const $ = (selector) => document.querySelector(selector);
const studioParams = new URLSearchParams(location.hash.slice(1));
const studioMode = studioParams.has('studio');
const status = (message, error = false) => {
  $('#status').textContent = message;
  $('#status').classList.toggle('error', error);
  if (error) console.error(message);
};
const pending = [];
const images = new Map();
let files;
let socket;
let audio;
let accessKey = '';
let reconnectTimer;
let reconnectDelay = 2000;
let generation = 0;
let lastSound = 0;

startWebcam($('#video'), $('#webcam-status'), window.Hls);
const setCameraPosition = startCameraView($('#video'), $('#camera-view'), (error) => {
  console.error('Kameranézet hiba:', error);
  $('#camera-render-status').textContent = 'A perspektivikus kameranézet nem működik. Frissítsd az oldalt vagy használj WebGL-t támogató böngészőt.';
  $('#camera-render-status').hidden = false;
});
const moveCamera = createCameraControls((position) => {
  if (setCameraPosition) setCameraPosition(position);
});

const ambience = $('#ambience');
ambience.volume = 0.18;
let ambienceError = '';
let effectsError = '';
const audioStatus = () => {
  const message = [ambienceError, effectsError].filter(Boolean).join(' ');
  $('#audio-status').textContent = message;
  $('#audio-status').hidden = !message;
  if (message) console.error(message);
};
ambience.addEventListener('playing', () => { ambienceError = ''; audioStatus(); });
ambience.addEventListener('error', () => {
  ambienceError = 'A városi hang nem tölthető be.';
  audioStatus();
});

function startAudio() {
  void ambience.play().catch((error) => {
    ambienceError = error.name === 'NotAllowedError'
      ? 'Az automatikus hanglejátszás tiltott. A LIVE Studio hangkeverőjében adj hozzá külön hangforrást.'
      : 'A városi hang nem játszható le.';
    console.error('Városi hang lejátszási hiba:', error);
    audioStatus();
  });
  try {
    audio ||= new AudioContext();
    void audio.resume().then(() => {
      effectsError = '';
      audioStatus();
    }).catch((error) => {
      console.error('Koppanások hangindítási hibája:', error);
      effectsError = 'A koppanások hangja nem indítható.';
      audioStatus();
    });
    setTimeout(() => {
      if (audio.state !== 'running') {
        effectsError = 'A koppanások hangját a böngésző letiltotta.';
        audioStatus();
      }
    }, 5000);
  } catch (error) {
    console.error('Hangindítási hiba:', error);
    effectsError = 'A koppanások hangja nem indítható.';
    audioStatus();
  }
}

const receiveGift = createGiftTracker((event, count) => {
  const image = findGiftImage(event, files);
  if (!image) status(`Hiányzó ikon: ${event.gift?.name || event.giftId}.`, true);
  pending.push({ image, giftId: event.giftId, remaining: count });
}, (...args) => {
  console.error(...args);
  status('Ajándékfeldolgozási figyelmeztetés; részletek a konzolban.', true);
});

async function connect(currentGeneration) {
  status('Euler jogosultság kérése…');
  try {
    const response = await fetch('/api/token', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessKey}` },
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401 || response.status === 503) {
        status(data.error || 'A kapcsolat nem indítható.', true);
        return;
      }
      throw new Error(data.error || `HTTP ${response.status}`);
    }
    if (currentGeneration !== generation) return;
    const url = new URL('wss://ws.eulerstream.com');
    url.searchParams.set('uniqueId', data.creator);
    url.searchParams.set('jwtKey', data.token);
    url.searchParams.set('features.schemaVersion', 'v3');
    url.searchParams.set('features.bundleEvents', 'true');
    url.searchParams.set('features.rawMessages', 'false');
    const connection = new WebSocket(url);
    socket = connection;
    status('Csatlakozás a TikTok LIVE-hoz…');
    connection.onopen = () => { status('Euler csatlakozott; várakozás a TikTok LIVE állapotára…'); };
    connection.onmessage = ({ data: raw }) => {
      try {
        for (const event of readEulerEvents(raw)) {
          if (event.type === 'WebcastGiftMessage') {
            receiveGift(event.data);
          } else if (event.type === 'WebcastChatMessage') {
            moveCamera(event.data);
          } else if (event.type === 'room.status') {
            const state = event.data?.state;
            if (state === 'connected') {
              reconnectDelay = 2000;
              status('TikTok LIVE csatlakoztatva.');
            } else if (state === 'offline' || state === 'ended') {
              status('A TikTok LIVE nem aktív vagy véget ért.', true);
            } else if (state === 'error' || state === 'reconnecting') {
              status('A TikTok-kapcsolat megszakadt; újracsatlakozás…', true);
            }
          } else if (event.type === 'decodeError') {
            console.error('Euler dekódolási hiba:', event.data?.message);
            status('TikTok-esemény dekódolása sikertelen.', true);
          }
        }
      } catch (error) {
        console.error('Euler üzenetfeldolgozási hiba:', error);
        status('Hibás Euler üzenet; az esemény nem dolgozható fel.', true);
      }
    };
    connection.onerror = () => status('Euler kapcsolati hiba.', true);
    connection.onclose = (event) => {
      if (currentGeneration !== generation) return;
      if ([4400, 4401, 4403].includes(event.code)) {
        status(`Euler hitelesítési hiba (${event.code}); ellenőrizd a beállításokat.`, true);
        return;
      }
      status(`LIVE kapcsolat megszakadt (${event.code}); újracsatlakozás…`, true);
      reconnectTimer = setTimeout(() => connect(currentGeneration), reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 30000);
    };
  } catch (error) {
    if (currentGeneration !== generation) return;
    console.error('Euler kapcsolódási hiba:', error);
    status(`Kapcsolódási hiba: ${error.message}. Újrapróbálás…`, true);
    reconnectTimer = setTimeout(() => connect(currentGeneration), reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  }
}

async function start(key) {
  key = key.trim();
  if (!key) { status('Add meg a tipjar hozzáférési kulcsát.', true); return; }
  $('#start').disabled = true;
  try {
    startAudio();
    if (!files) {
      const response = await fetch('/gift-manifest.json');
      if (!response.ok) throw new Error(`Ajándéklista: HTTP ${response.status}`);
      const names = await response.json();
      files = new Map();
      for (const name of names) {
        files.set(name, name);
        files.set(name.slice(0, 32).toLowerCase(), name);
      }
    }
    accessKey = key;
    $('#access').value = '';
    clearTimeout(reconnectTimer);
    generation++;
    socket?.close();
    void connect(generation);
    $('#controls').hidden = true;
    $('#show').hidden = false;
  } catch (error) {
    console.error('Indítási hiba:', error);
    status(`Indítási hiba: ${error.message}`, true);
  } finally { $('#start').disabled = false; }
}
$('#start').addEventListener('click', () => { void start($('#access').value); });
$('#test').addEventListener('click', () => {
  pending.push({ image: 'eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp', giftId: '5655', remaining: 1 });
});
$('#hide').addEventListener('click', () => { $('#controls').hidden = true; $('#show').hidden = false; });
$('#show').addEventListener('click', () => { $('#controls').hidden = false; $('#show').hidden = true; });

function knock(speed) {
  if (!audio || audio.state !== 'running' || performance.now() - lastSound < 55 || speed < 1.4) return;
  lastSound = performance.now();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const time = audio.currentTime;
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(420 + Math.random() * 200, time);
  oscillator.frequency.exponentialRampToValueAtTime(180, time + 0.045);
  gain.gain.setValueAtTime(Math.min(0.13, speed * 0.012), time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(time);
  oscillator.stop(time + 0.1);
}
function startPhysics() {
  const { Engine, Bodies, Composite, Events } = Matter;
  const engine = Engine.create({ enableSleeping: true });
  const wall = { isStatic: true, friction: 0.35, restitution: 0.16, label: 'wall' };
  Composite.add(engine.world, [
    Bodies.rectangle(94, 627, 14, 260, wall),
    Bodies.rectangle(356, 627, 14, 260, wall),
    Bodies.rectangle(225, 758, 276, 16, wall)
  ]);
  Events.on(engine, 'collisionStart', ({ pairs }) => {
    for (const pair of pairs) {
      const a = pair.bodyA.velocity;
      const b = pair.bodyB.velocity;
      knock(Math.hypot(a.x - b.x, a.y - b.y));
    }
  });
  const context = $('#jar').getContext('2d');
  let lastFrame = 0;
  let accumulator = 0;
  let lastSpawn = 0;
  function draw(now) {
    if (!lastFrame) lastFrame = now;
    accumulator += Math.min(100, now - lastFrame);
    lastFrame = now;
    while (accumulator >= 1000 / 60) {
      Engine.update(engine, 1000 / 60);
      accumulator -= 1000 / 60;
    }
    if (pending.length && now - lastSpawn >= 140) {
      const item = pending[0];
      if (item.image && !images.has(item.image)) {
        const image = new Image();
        image.onerror = () => status(`Az ajándékkép nem tölthető be: ${item.giftId}.`);
        image.src = `/gifts/${encodeURIComponent(item.image)}`;
        images.set(item.image, image);
      }
      const body = Bodies.circle(135 + Math.random() * 180, 35, 18, {
        restitution: 0.22, friction: 0.25, frictionAir: 0.005, density: 0.002, label: 'gift'
      });
      body.gift = item;
      Composite.add(engine.world, body);
      if (--item.remaining === 0) pending.shift();
      lastSpawn = now;
    }
    context.clearRect(0, 0, 450, 800);
    context.fillStyle = 'rgba(190, 232, 247, 0.10)';
    context.fillRect(100, 495, 250, 255);
    for (const body of Composite.allBodies(engine.world)) {
      if (body.label !== 'gift') continue;
      if (body.position.y > 850 || body.position.x < -80 || body.position.x > 530) {
        Composite.remove(engine.world, body);
        continue;
      }
      context.save();
      context.translate(body.position.x, body.position.y);
      context.rotate(body.angle);
      const image = images.get(body.gift.image);
      if (image?.complete && image.naturalWidth) context.drawImage(image, -18, -18, 36, 36);
      else {
        context.fillStyle = '#e8b3dc';
        context.beginPath();
        context.arc(0, 0, 17, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#362342';
        context.font = 'bold 9px sans-serif';
        context.textAlign = 'center';
        context.fillText(body.gift.giftId, 0, 3, 31);
      }
      context.restore();
    }
    context.strokeStyle = 'rgba(220, 247, 255, 0.9)';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(98, 495);
    context.lineTo(98, 737);
    context.quadraticCurveTo(98, 754, 115, 754);
    context.lineTo(335, 754);
    context.quadraticCurveTo(352, 754, 352, 737);
    context.lineTo(352, 495);
    context.stroke();
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(88, 495);
    context.lineTo(362, 495);
    context.stroke();
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fillRect(108, 510, 9, 215);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
startPhysics();
if (studioMode) void start(studioParams.get('studio') || '');
