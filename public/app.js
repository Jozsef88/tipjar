const role = new URLSearchParams(location.search).get('role');
const token = location.hash.slice(1);
const $ = (selector) => document.querySelector(selector);
const pages = { camera: '#camera-page', viewer: '#viewer-page', control: '#control-page' };
const page = pages[role] || '#home';
$(page).hidden = false;
if (!role) {
  for (const name of Object.keys(pages)) $(`#${name}-link`).href = `?role=${name}#${token}`;
  if (!token) $('#home-error').textContent = 'Hiányzik a hozzáférési kulcs. A szerver által kiírt teljes címet nyisd meg.';
}

let socket;
let peer;
let stream;
let facing = 'user';
let lastGift = 0;
let peerQueue = Promise.resolve();
let queuedCandidates = [];
const statusElement = role === 'camera' ? $('#camera-status') : role === 'viewer' ? $('#viewer-notice') : $('#control-status');
let statusTimer;
function status(message, temporary = false) {
  if (!statusElement) return;
  statusElement.hidden = false;
  statusElement.textContent = message;
  clearTimeout(statusTimer);
  if (temporary && role === 'viewer') statusTimer = setTimeout(() => { statusElement.hidden = true; }, 4000);
}
function send(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  else status('A szerver nem kapcsolódik; az esemény nem küldhető.');
}
function closePeer() {
  if (peer) {
    peer.onconnectionstatechange = null;
    peer.onicecandidate = null;
    peer.close();
    peer = undefined;
  }
  if (role === 'viewer') $('#remote-video').srcObject = null;
  queuedCandidates = [];
}
function makePeer() {
  closePeer();
  const connection = new RTCPeerConnection({ iceServers: [] });
  let descriptionSent = false;
  const localCandidates = [];
  peer = connection;
  if (role === 'camera' && stream) {
    for (const track of stream.getTracks()) connection.addTrack(track, stream);
  }
  connection.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    if (descriptionSent) send({ type: 'candidate', candidate });
    else localCandidates.push(candidate);
  };
  connection.flushCandidates = () => {
    descriptionSent = true;
    for (const candidate of localCandidates) send({ type: 'candidate', candidate });
    localCandidates.length = 0;
  };
  connection.ontrack = (event) => {
    $('#remote-video').srcObject = event.streams[0];
    status('A kamera csatlakozott.', true);
  };
  connection.onconnectionstatechange = () => {
    if (['failed', 'disconnected'].includes(connection.connectionState)) {
      status('A kamerakapcsolat megszakadt. Frissítsd mindkét telefonon az oldalt.');
    }
  };
  return connection;
}
async function signal(message) {
  if (message.type === 'peer-left') {
    closePeer();
    status('Várakozás a másik telefonra…');
  } else if (message.type === 'peer-ready' && role === 'camera') {
    if (!stream) { status('A megjelenítő várakozik. Indítsd el a kamerát.'); return; }
    const connection = makePeer();
    await connection.setLocalDescription(await connection.createOffer());
    send({ type: 'offer', description: connection.localDescription });
    connection.flushCandidates();
  } else if (message.type === 'offer' && role === 'viewer') {
    const connection = makePeer();
    await connection.setRemoteDescription(message.description);
    for (const candidate of queuedCandidates.splice(0)) await connection.addIceCandidate(candidate);
    await connection.setLocalDescription(await connection.createAnswer());
    send({ type: 'answer', description: connection.localDescription });
    connection.flushCandidates();
  } else if (message.type === 'answer' && role === 'camera' && peer) {
    await peer.setRemoteDescription(message.description);
    for (const candidate of queuedCandidates.splice(0)) await peer.addIceCandidate(candidate);
  } else if (message.type === 'candidate' && peer) {
    if (peer.remoteDescription) await peer.addIceCandidate(message.candidate);
    else queuedCandidates.push(message.candidate);
  }
}
function connect(takeover = false) {
  if (!token) { status('Hiányzik a hozzáférési kulcs. Nyisd meg a teljes szervercímet.'); return; }
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ token, role, last: String(lastGift) });
  if (takeover) params.set('takeover', '1');
  socket = new WebSocket(`${scheme}//${location.host}/socket?${params}`);
  socket.onopen = () => {
    if (role !== 'control') $(`#${role}-reconnect`).hidden = true;
    status(role === 'camera' ? 'Csatlakozva. Indítsd el a kamerát.' : 'Szerver csatlakoztatva.', true);
  };
  socket.onmessage = ({ data }) => {
    let message;
    try { message = JSON.parse(data); } catch (error) { console.error('Hibás szerverüzenet:', error); return; }
    if (message.type === 'status') status(message.message, role === 'viewer');
    else if (message.type === 'diagnostic' && role === 'control') $('#control-diagnostic').textContent = message.message;
    else if (message.type === 'gift' && role === 'viewer') {
      if (message.id > lastGift) {
        lastGift = message.id;
        enqueueGift(message);
        send({ type: 'gift-received', id: message.id });
      }
    } else {
      peerQueue = peerQueue.then(() => signal(message)).catch((error) => {
        console.error('Kamerakapcsolat hiba:', error);
        status(`Kamerakapcsolat hiba: ${error.message}`);
      });
    }
  };
  socket.onclose = (event) => {
    closePeer();
    if (event.code === 4009 && role !== 'control') {
      status(`${event.reason}. Zárd be a másik azonos szerepű oldalt, vagy vedd át itt.`);
      $(`#${role}-reconnect`).hidden = false;
      return;
    }
    if (event.code === 1008) { status(`Kapcsolat lezárva: ${event.reason}`); return; }
    status('Szerverkapcsolat megszakadt, újracsatlakozás…');
    setTimeout(() => connect(), 2000);
  };
  socket.onerror = () => status('Nem érhető el a szerver.');
}
if (pages[role]) {
  if (role !== 'control') $(`#${role}-reconnect`).onclick = () => connect(true);
  connect();
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    status('A kamera használatához HTTPS és megbízható tanúsítvány szükséges.');
    return;
  }
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = next;
    $('#preview').srcObject = stream;
    $('#switch-camera').hidden = false;
    status('Kamera aktív. Várakozás a megjelenítőre…');
    send({ type: 'camera-started' });
  } catch (error) {
    console.error('Kamerahiba:', error);
    status(`A kamera nem indítható: ${error.message}`);
  }
}
if (role === 'camera') {
  $('#start-camera').onclick = startCamera;
  $('#switch-camera').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; void startCamera(); };
}
if (role === 'control') {
  $('#test-one').onclick = () => send({ type: 'test', count: 1 });
  $('#test-ten').onclick = () => send({ type: 'test', count: 10 });
  $('#test-variety').onclick = () => send({ type: 'test-variety' });
}

const pending = [];
const images = new Map();
let audio;
let lastSound = 0;
let physics;
function enqueueGift(item) {
  if (!item.image) {
    status(`Hiányzó ikon: ${item.name} (${item.giftId})`);
  }
  pending.push({ ...item, remaining: item.count });
}
function loadGiftImage(item) {
  if (item.image && !images.has(item.image)) {
    const image = new Image();
    image.src = `/gifts/${encodeURIComponent(item.image)}`;
    image.onerror = () => status(`Az ikon nem tölthető be: ${item.name}`);
    images.set(item.image, image);
  }
}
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
  physics = { engine, Bodies, Composite };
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
      loadGiftImage(item);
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
if (role === 'viewer') {
  startPhysics();
  $('#viewer-start').onclick = async () => {
    try {
      audio ??= new AudioContext();
      await audio.resume();
      $('#viewer-start').hidden = true;
      if (document.documentElement.requestFullscreen) {
        try { await document.documentElement.requestFullscreen(); }
        catch (error) { console.warn('Teljes képernyő nem érhető el:', error); }
      }
    } catch (error) {
      console.error('Hang vagy teljes képernyő hiba:', error);
      status(`Nem sikerült engedélyezni: ${error.message}`);
    }
  };
}
