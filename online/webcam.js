const webcamUrl = 'https://live.justbudapest.com/memfs/67a38dca-b52d-4f64-adc3-bae97205e180.m3u8';

export function startWebcam(video, notice, Hls) {
  const showError = (message) => {
    notice.textContent = message;
    notice.hidden = false;
  };
  video.addEventListener('playing', () => { notice.hidden = true; });
  video.addEventListener('error', () => {
    showError('Az élőkép nem játszható le. Frissítsd az oldalt.');
  });

  if (Hls?.isSupported()) {
    const player = new Hls();
    player.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return;
      console.error('Élőkép lejátszási hiba:', data.type, data.details);
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        showError('Az élőkép kapcsolata megszakadt. Újracsatlakozás…');
        setTimeout(() => player.startLoad(), 10000);
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        showError('Az élőkép lejátszása megszakadt. Újrapróbálás…');
        player.recoverMediaError();
      } else {
        showError('Az élőkép nem játszható le. Frissítsd az oldalt.');
        player.destroy();
      }
    });
    player.loadSource(webcamUrl);
    player.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = webcamUrl;
  } else {
    showError('Ez a böngésző nem támogatja az élőkép lejátszását.');
  }
}
