/* DOM builders. Feed text only ever goes through textContent. */
import { state } from './store.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter(Boolean));
  return el;
}

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

export function ago(time) {
  if (!time) return '';
  const min = Math.max(1, Math.round((Date.now() - time) / 60000));
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function picture(src, fallback, eager) {
  const img = h('img', { src, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => {
    if (fallback && img.src !== fallback) { img.src = fallback; return; }
    const box = img.closest('.media');
    box?.closest('.story')?.classList.add('noimg');
    box?.remove();
  });
  return img;
}

export const badge = s => h('span', { class: 'badge', style: `--c:${s.color}`, text: s.source });

function media(s, eager) {
  if (!s.image && !s.video) return null;
  const box = h('div', { class: 'media' },
    s.image ? picture(s.image, s.fallback, eager) : h('video', { src: s.video + '#t=0.1', preload: 'metadata', muted: true, playsinline: '' }));
  if (s.video || s.youtube) box.append(h('button', { class: 'play', 'data-action': 'play', 'aria-label': `Play video: ${s.title}` }, icon('play')));
  return box;
}

/* variant: lead | card | row */
export function storyEl(s, variant, i = 0) {
  const saved = Boolean(state.saved[s.id]);
  const meta = h('div', { class: 'meta' }, badge(s), h('span', { text: ago(s.time) }),
    h('div', { class: 'quick' },
      h('button', { 'data-action': 'explain', 'aria-label': 'Explain this story', title: 'Explain' }, icon('spark')),
      h('button', { 'data-action': 'save', 'aria-label': 'Save for later', title: 'Save for later', 'aria-pressed': String(saved) }, icon('mark'))));
  const title = h('h4', { class: 'headline', text: s.title });
  const dek = s.summary && h('p', { class: 'dek', text: s.summary });
  const hit = h('button', { class: 'story-hit', 'data-action': 'open', 'aria-label': `Read: ${s.title}` });
  const pic = media(s, variant === 'lead');
  const cls = `story ${variant} enter${pic ? '' : ' noimg text'}`;
  const props = { class: cls, style: `--i:${Math.min(i, 8)}`, 'data-id': s.id };
  if (variant === 'lead') return h('article', props, h('div', { class: 'lead-copy' }, title, dek, meta), pic, hit);
  if (variant === 'row') return h('article', props, h('div', { class: 'text-col' }, title), pic, meta, hit);
  return h('article', props, pic, title, !pic && dek, meta, hit);
}

/* Minimal markdown: headings, bullets, bold. */
export function markdown(target, text) {
  target.replaceChildren();
  let list;
  const inline = (el, str) => {
    str.split(/(\*\*[^*]+\*\*)/).forEach(p => el.append(p.startsWith('**') && p.endsWith('**') ? h('strong', { text: p.slice(2, -2) }) : p));
    return el;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { list = null; continue; }
    const bullet = line.match(/^(?:[-*]|\d+\.)\s+(.*)/);
    if (bullet) {
      if (!list) target.append(list = h('ul'));
      list.append(inline(h('li'), bullet[1]));
      continue;
    }
    list = null;
    const head = line.match(/^#+\s+(.*)/);
    target.append(inline(h(head ? 'h3' : 'p'), head ? head[1] : line));
  }
}
