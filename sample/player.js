export function createPlayer(available, random = Math.random, now = () => performance.now()) {
  const files = new Set(available);
  const branches = [
    Array.from({ length: 7 }, (_, i) => `v1.${String(i + 1).padStart(3, '0')}`),
    Array.from({ length: 8 }, (_, i) => `v2.${String(i + 1).padStart(3, '0')}`),
    Array.from({ length: 8 }, (_, i) => `v3.${String(i + 1).padStart(3, '0')}`)
  ];
  let base = '000';
  let branch = [];
  let index = -1;
  let feedingRequested = false;
  let lastRoseAt = -Infinity;
  let feeding = null;
  let step = 0;
  let eatingStep = 0;
  let reverse = false;

  function feedFiles(name) {
    return [1, 2, 3].map((n) => `${name}.feeding.${String(n).padStart(2, '0')}`)
      .filter((file) => files.has(file));
  }

  return {
    get current() { return feeding ? `${feeding[step]}${reverse ? '.reverse' : ''}` : base; },
    get feedingPending() { return feedingRequested; },
    candidates() {
      if (feeding) {
        return [...new Set([feeding[step + 1], step === eatingStep && feeding[step], '000'].filter(Boolean))];
      }
      const next = base === '000'
        ? branches.map((items) => items[0])
        : [branch[index + 1] || '000'];
      return [...next, ...feedFiles(base).slice(0, 1)];
    },
    addRoses(count, receivedAt = now()) {
      if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(receivedAt) || receivedAt < 0) {
        throw new Error('Érvénytelen rózsaesemény.');
      }
      lastRoseAt = receivedAt;
      if (!feeding || step > eatingStep) feedingRequested = true;
    },
    advance() {
      if (feeding) {
        if (step === eatingStep) {
          if (reverse) {
            reverse = false;
            return feeding[step];
          }
          if (now() - lastRoseAt < 3000) {
            if (feeding[step].endsWith('.feeding.02')) {
              reverse = true;
              return `${feeding[step]}.reverse`;
            }
            return feeding[step];
          }
        }
        if (++step < feeding.length) return feeding[step];
        feeding = null;
        base = '000';
        branch = [];
        index = -1;
        return base;
      }
      const feed = feedFiles(base);
      if (feedingRequested && feed.length) {
        feedingRequested = false;
        feeding = feed;
        step = 0;
        reverse = false;
        const eating = feeding.indexOf(`${base}.feeding.02`);
        eatingStep = eating >= 0 ? eating : 0;
        return feeding[step];
      }
      if (base === '000') {
        branch = branches[Math.floor(random() * branches.length)];
        index = 0;
      } else {
        index++;
      }
      if (index >= branch.length) {
        base = '000';
        branch = [];
        index = -1;
      } else {
        base = branch[index];
      }
      if (!files.has(base)) throw new Error(`Hiányzó alap animáció: ${base}.gif`);
      return base;
    }
  };
}
