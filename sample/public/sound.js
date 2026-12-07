export function createSounds({ audioFactory = (url) => new Audio(url), random = Math.random,
  timers = globalThis, onBlocked, onReady, onError }) {
  const audio = Object.fromEntries(['meow', 'purr', 'eating'].map((name) => {
    const element = audioFactory(`/sounds/${name}.mp3`);
    element.preload = 'auto';
    element.addEventListener('error', () => onError(`A(z) ${name} hangfájl nem tölthető be.`));
    return [name, element];
  }));
  audio.meow.playbackRate = 2;
  audio.meow.preservesPitch = true;
  audio.purr.volume = 0.6;
  audio.eating.volume = 0.7;
  audio.eating.loop = true;

  const generations = { meow: 0, purr: 0, eating: 0 };
  const scheduled = new Set();
  let purrTimer;
  let eatingActive = false;

  function schedule(callback, delay) {
    const id = timers.setTimeout(() => {
      scheduled.delete(id);
      callback();
    }, delay);
    scheduled.add(id);
    return id;
  }
  function clearScheduled() {
    for (const id of scheduled) timers.clearTimeout(id);
    scheduled.clear();
    purrTimer = undefined;
  }
  function stop(name) {
    generations[name]++;
    audio[name].pause();
    audio[name].currentTime = 0;
  }
  function start(name) {
    stop(name);
    const generation = generations[name];
    let playing;
    try {
      playing = audio[name].play();
    } catch (failure) {
      onError(`A(z) ${name} hang nem játszható le: ${failure.message}`);
      return;
    }
    Promise.resolve(playing).then(() => {
      if (generation === generations[name]) onReady();
    }).catch((failure) => {
      if (generation !== generations[name]) return;
      if (failure.name === 'NotAllowedError') onBlocked();
      else onError(`A(z) ${name} hang nem játszható le: ${failure.message}`);
    });
  }
  function startEating() {
    if (!eatingActive) {
      eatingActive = true;
      start('eating');
    }
  }
  function stopEating() {
    eatingActive = false;
    stop('eating');
  }

  return {
    animation(name, duration, feedingPending) {
      clearScheduled();
      stop('purr');
      stop('meow');
      if (/^(?:000|v[123]\.\d{3})$/.test(name)) {
        stopEating();
        if (!feedingPending && random() < 0.2) {
          purrTimer = schedule(() => start('purr'), duration * (0.05 + random() * 0.4));
        }
        if (name === 'v1.003') {
          schedule(() => { stop('purr'); start('meow'); }, 1450);
          schedule(() => stop('meow'), 2300);
        }
      } else if (name.endsWith('.feeding.01')) {
        stopEating();
        schedule(startEating, Math.max(0, duration - 650));
      } else if (name.endsWith('.feeding.02')) {
        startEating();
      } else if (name.endsWith('.feeding.03')) {
        schedule(stopEating, 650);
      } else {
        stopEating();
      }
    },
    rose() {
      if (purrTimer !== undefined) {
        timers.clearTimeout(purrTimer);
        scheduled.delete(purrTimer);
        purrTimer = undefined;
      }
      stop('purr');
    },
    stop() {
      clearScheduled();
      stop('purr');
      stop('meow');
      stopEating();
    },
    async unlock() {
      const probe = audioFactory('/sounds/eating.mp3');
      probe.volume = 0.01;
      try {
        await probe.play();
        probe.pause();
        onReady();
        if (eatingActive) start('eating');
      } catch (failure) {
        probe.pause();
        if (failure.name === 'NotAllowedError') onBlocked();
        else onError(`A hang engedélyezése nem sikerült: ${failure.message}`);
      }
    }
  };
}
