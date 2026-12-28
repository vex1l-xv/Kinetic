/* Spring-driven overlays, drag to dismiss, drag to reorder. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const from = dialog => dialog.classList.contains('drawer') ? 'translateX(-102%)'
  : dialog.classList.contains('sheet') ? 'translateY(102%)' : 'translateY(24px) scale(.96)';

export function animate(el, frames, options) {
  if (reduce.matches) return Promise.resolve();
  try { return el.animate(frames, options).finished.catch(() => {}); }
  catch { return el.animate(frames, { ...options, easing: 'ease-out' }).finished.catch(() => {}); }
}

export function openDialog(dialog) {
  if (dialog.open) return;
  dialog.classList.remove('closing');
  dialog.showModal();
  const panel = dialog.querySelector('.panel');
  panel.getAnimations().forEach(a => a.cancel());
  animate(panel, [{ transform: from(dialog) }, { transform: 'none' }], { duration: 620, easing: css('--spring') });
}

export async function closeDialog(dialog, start = 'none') {
  if (!dialog.open || dialog.classList.contains('closing')) return;
  dialog.classList.add('closing');
  const panel = dialog.querySelector('.panel');
  await animate(panel, [{ transform: start }, { transform: from(dialog) }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  dialog.close();
  dialog.classList.remove('closing');
  panel.style.transform = '';
  panel.getAnimations().forEach(a => a.cancel());
}

export function setupDialogs() {
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('cancel', e => { e.preventDefault(); closeDialog(dialog); });
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', e => { pressedOutside = e.target === dialog; });
    dialog.addEventListener('click', e => {
      if ((e.target === dialog && pressedOutside) || e.target.closest('[data-close]')) closeDialog(dialog);
    });
  }
  const sheet = document.getElementById('sheet');
  const grab = sheet.querySelector('.grab');
  const panel = sheet.querySelector('.panel');
  grab.addEventListener('pointerdown', e => {
    const y0 = e.clientY, t0 = performance.now();
    let dy = 0;
    grab.setPointerCapture(e.pointerId);
    const move = ev => { dy = Math.max(0, ev.clientY - y0); panel.style.transform = `translateY(${dy}px)`; };
    const up = () => {
      ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => grab.removeEventListener(n, i ? up : move));
      const flick = dy / (performance.now() - t0) > .6;
      const start = `translateY(${dy}px)`;
      panel.style.transform = '';
      if (dy > 140 || (flick && dy > 30)) closeDialog(sheet, start);
      else animate(panel, [{ transform: start }, { transform: 'none' }], { duration: 500, easing: css('--spring') });
    };
    grab.addEventListener('pointermove', move);
    grab.addEventListener('pointerup', up);
    grab.addEventListener('pointercancel', up);
  });
}

/* FLIP: remember positions, mutate, then spring from the old spot. */
export function flip(list, mutate, skip) {
  const before = new Map([...list.children].map(el => [el, el.getBoundingClientRect().top]));
  mutate();
  for (const el of list.children) {
    const delta = before.get(el) - el.getBoundingClientRect().top;
    if (delta && el !== skip) animate(el, [{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: 450, easing: css('--spring') });
  }
}

export function sortable(list, onDone) {
  list.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    e.preventDefault();
    const row = grip.closest('li');
    let origin = e.clientY;
    // Listen on window: moving the row in the DOM would drop pointer capture.
    row.classList.add('dragging');
    const move = ev => {
      const prev = row.previousElementSibling, next = row.nextElementSibling;
      let dy = ev.clientY - origin;
      const h = row.offsetHeight;
      if (prev && dy < -h / 2) { flip(list, () => list.insertBefore(prev, row.nextSibling), row); origin -= h; dy += h; }
      else if (next && dy > h / 2) { flip(list, () => list.insertBefore(next, row), row); origin += h; dy -= h; }
      row.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      animate(row, [{ transform: row.style.transform || 'none' }, { transform: 'none' }], { duration: 350, easing: css('--spring') });
      row.style.transform = '';
      row.classList.remove('dragging');
      onDone([...list.children].map(li => li.dataset.id));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
