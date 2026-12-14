const throwEasing = 'cubic-bezier(0.16, 1, 0.3, 1)';
const dealEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';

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

function flightFrames({ from, to, index, fullWidth, opacity = 1 }, kind) {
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
  const lift = Math.max(36, Math.min(90, Math.hypot(to.x - from.x, to.y - from.y) * 0.27));
  const arc = {
    x: from.x + (to.x - from.x) * 0.68,
    y: from.y + (to.y - from.y) * 0.68 - lift,
    width: fullWidth, height: fullWidth * 1.4,
    angle: direction * 10,
  };
  return [
    { transform: start },
    { offset: 0.64, transform: transformAt(arc, to, 1.12) },
    { offset: 0.88, transform: transformAt({ ...arc, x: to.x, y: to.y - lift * 0.23, angle: -direction * 10 }, to) },
    { transform: end },
  ];
}

export function createCardAnimator() {
  const overlay = document.getElementById('card-animation-overlay') ?? document.createElement('div');
  overlay.id = 'card-animation-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  if (overlay.parentElement !== document.body) document.body.append(overlay);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = true;
  let finishActive;
  let activeKind;

  function canAnimate(kind = 'throw') {
    return enabled && (kind === 'throw' || !reducedMotion.matches) && typeof overlay.animate === 'function';
  }

  function skip() {
    if (!finishActive) return false;
    finishActive();
    return true;
  }

  reducedMotion.addEventListener('change', () => {
    if (activeKind && activeKind !== 'throw' && reducedMotion.matches) skip();
  });

  function play(flights, { kind, duration, stagger = 0, hide, signal, onFirstLand }) {
    if (signal.aborted || !canAnimate(kind) || !flights.length) return Promise.resolve();
    skip();
    return new Promise((resolve) => {
      const animations = [];
      const flyers = [];
      let timer;
      let landed = false;
      function finish() {
        if (finishActive !== finish) return;
        finishActive = undefined;
        activeKind = undefined;
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        for (const animation of animations) animation.cancel();
        for (const flyer of flyers) flyer.remove();
        for (const element of hide) element.classList.remove('card-animation-hidden');
        resolve();
      }
      finishActive = finish;
      activeKind = kind;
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
          flyers.push(deck);
          overlay.append(deck);
        }
        const completed = flights.map((flight, index) => {
          const flyer = document.createElement('div');
          flyer.className = `card-animation-flyer card-animation-flyer--${kind}`;
          flyer.style.width = `${flight.to.width}px`;
          flyer.style.height = `${flight.to.height}px`;
          if (kind === 'deal') flyer.style.opacity = '0';
          flyer.append(flight.card.cloneNode(true));
          flyers.push(flyer);
          overlay.append(flyer);
          const animation = flyer.animate(flightFrames({ ...flight, index }, kind), {
            duration, delay: index * stagger,
            easing: kind === 'throw' ? throwEasing : kind === 'sweep' ? 'ease-in' : dealEasing,
            fill: kind === 'deal' ? 'forwards' : 'both',
          });
          animations.push(animation);
          return animation.finished.then(() => {
            if (finishActive !== finish || landed) return;
            landed = true;
            onFirstLand?.();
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
    skipDeal() { return activeKind === 'deal' && skip(); },
    setEnabled(value) {
      enabled = value;
      if (!enabled) skip();
    },
    throwCards(flights, hide, signal, duration, onFirstLand) {
      return play(flights, { kind: 'throw', duration, stagger: 55, hide, signal, onFirstLand });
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
