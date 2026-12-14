export function bindHandSwipe(hand, { canSelect, isSelected, toggle, paint }) {
  let gesture;
  let suppressClick = false;

  function cardButton(target) {
    const button = target?.closest('button[data-card-id]');
    return hand.contains(button) ? button : null;
  }

  function reset() {
    if (!gesture) return;
    const { button, pointerId } = gesture;
    gesture = undefined;
    if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    hand.classList.remove('is-swiping');
  }

  hand.addEventListener('pointerdown', (event) => {
    if (gesture || !event.isPrimary || event.button !== 0 || !canSelect()) return;
    const button = cardButton(event.target);
    if (!button) return;
    const start = button.dataset.cardId;
    suppressClick = false;
    gesture = {
      button, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      value: !isSelected(start), last: start, visited: new Set(),
    };
    button.setPointerCapture(event.pointerId);
  });

  function sweep(event) {
    if (gesture?.pointerId !== event.pointerId || !canSelect()) return;
    const { x, y, visited } = gesture;
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    const distance = Math.hypot(dx, dy);
    const changed = new Set();
    const order = Array.from(hand.children, (button) => button.dataset.cardId);
    if (!suppressClick) {
      if (distance < 7) return;
      suppressClick = true;
      hand.classList.add('is-swiping');
      changed.add(gesture.last);
    }

    // Pointer capture keeps events on the hand even when the pointer leaves it.
    // Sample the path so a quick swipe can still reach cards between events.
    const steps = Math.min(60, Math.ceil(distance / 8));
    for (let step = 1; step <= steps; step += 1) {
      const point = document.elementFromPoint(x + dx * step / steps, y + dy * step / steps);
      const id = cardButton(point)?.dataset.cardId;
      if (!id || id === gesture.last) continue;
      const from = order.indexOf(gesture.last);
      const to = order.indexOf(id);
      for (let index = Math.min(from, to); index <= Math.max(from, to); index += 1) {
        if (!visited.has(order[index])) changed.add(order[index]);
      }
      gesture.last = id;
    }
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    for (const id of changed) visited.add(id);
    if (changed.size) paint(changed, gesture.value);
  }

  hand.addEventListener('pointermove', sweep);
  hand.addEventListener('pointerup', (event) => {
    if (gesture?.pointerId !== event.pointerId) return;
    sweep(event);
    reset();
  });
  function cancel(event) {
    if (gesture?.pointerId !== event.pointerId) return;
    suppressClick = true;
    reset();
  }
  hand.addEventListener('pointercancel', cancel);
  hand.addEventListener('lostpointercapture', cancel);
  hand.addEventListener('dragstart', (event) => event.preventDefault());
  hand.addEventListener('click', (event) => {
    const button = cardButton(event.target);
    if (!button || !canSelect() || (event.detail > 0 && suppressClick)) return;
    toggle(button.dataset.cardId);
  });

  return reset;
}
