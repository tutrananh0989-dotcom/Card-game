const throwEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function cardPose(element, rotatedBy = element) {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const transform = getComputedStyle(rotatedBy).transform;
  const matrix = transform === 'none' ? null : new DOMMatrixReadOnly(transform);
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    width: parseFloat(style.width) || rect.width,
    height: parseFloat(style.height) || rect.height,
    angle: matrix ? Math.atan2(matrix.b, matrix.a) * 180 / Math.PI : 0,
  };
}

function transformAt(frame, size, scale = 1) {
  return `translate3d(${frame.x - size.width / 2}px, ${frame.y - size.height / 2}px, 0)
    rotate(${frame.angle}deg) scale(${frame.width / size.width * scale}, ${frame.height / size.height * scale})`;
}

function flightFrames({ from, to, index, opacity = 1 }, kind) {
  const start = transformAt(from, to);
  const end = transformAt(to, to);
  if (kind === 'sweep') {
    return [{ transform: start, opacity }, { transform: end, opacity: 0 }];
  }
  if (kind === 'deal') {
    return [
      { transform: start, opacity: 0 },
      { offset: 0.2, opacity: 1 },
      { transform: end, opacity: 1 },
    ];
  }
  const direction = from.angle ? -Math.sign(from.angle) : index % 2 ? -1 : 1;
  const lift = Math.min(48, Math.hypot(to.x - from.x, to.y - from.y) * 0.16);
  const arc = {
    ...to, x: from.x * 0.28 + to.x * 0.72, y: from.y * 0.28 + to.y * 0.72 - lift,
    width: from.width * 0.28 + to.width * 0.72, height: from.height * 0.28 + to.height * 0.72,
    angle: to.angle + direction * 12,
  };
  return [
    { transform: start },
    { offset: 0.72, transform: transformAt(arc, to, 1.05) },
    { offset: 0.89, transform: transformAt(to, to, 1.035) },
    { transform: end },
  ];
}

export function createCardAnimator() {
  const overlay = document.createElement('div');
  overlay.className = 'card-animation-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = true;
  let finishActive;

  function canAnimate() {
    return enabled && !reducedMotion.matches && typeof overlay.animate === 'function';
  }

  function skip() {
    if (!finishActive) return false;
    finishActive();
    return true;
  }

  reducedMotion.addEventListener('change', skip);

  function play(flights, { kind, duration, stagger = 0, hide, signal, onLand }) {
    if (signal.aborted || !canAnimate() || !flights.length) return Promise.resolve();
    skip();
    return new Promise((resolve) => {
      const animations = [];
      let timer;
      function finish() {
        if (finishActive !== finish) return;
        finishActive = undefined;
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        for (const animation of animations) animation.cancel();
        overlay.replaceChildren();
        for (const element of hide) element.classList.remove('card-animation-hidden');
        resolve();
      }
      finishActive = finish;
      signal.addEventListener('abort', finish, { once: true });
      try {
        for (const element of hide) element.classList.add('card-animation-hidden');
        if (kind === 'deal') {
          const { card, from } = flights[0];
          const deck = document.createElement('div');
          deck.className = 'card-animation-flyer card-animation-deck';
          deck.style.width = `${from.width}px`;
          deck.style.height = `${from.height}px`;
          deck.style.transform = transformAt(from, from);
          deck.append(card.cloneNode(true));
          overlay.append(deck);
        }
        const completed = flights.map((flight, index) => {
          const flyer = document.createElement('div');
          flyer.className = 'card-animation-flyer';
          flyer.style.width = `${flight.to.width}px`;
          flyer.style.height = `${flight.to.height}px`;
          if (kind === 'deal') flyer.style.opacity = '0';
          flyer.append(flight.card.cloneNode(true));
          overlay.append(flyer);
          const animation = flyer.animate(flightFrames({ ...flight, index }, kind), {
            duration, delay: index * stagger,
            easing: kind === 'sweep' ? 'ease-in' : throwEasing,
            fill: kind === 'deal' ? 'forwards' : 'both',
          });
          animations.push(animation);
          return animation.finished.then(() => {
            if (finishActive === finish) onLand?.();
          }, () => flyer.remove());
        });
        timer = setTimeout(finish, duration + (flights.length - 1) * stagger + 90);
        Promise.all(completed).then(finish, finish);
      } catch {
        finish();
      }
    });
  }

  return {
    canAnimate,
    skip,
    setEnabled(value) {
      enabled = value;
      if (!enabled) skip();
    },
    throwCards(flights, hide, signal, onLand) {
      return play(flights, { kind: 'throw', duration: 340, stagger: 45, hide, signal, onLand });
    },
    deal(flights, hide, signal) {
      const stagger = Math.min(24, 330 / Math.max(1, flights.length - 1));
      return play(flights, { kind: 'deal', duration: 220, stagger, hide, signal });
    },
    sweep(flights, hide, signal) {
      return play(flights, { kind: 'sweep', duration: 300, hide, signal });
    },
  };
}
