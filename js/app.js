import { SOURCES } from './config.js';
import * as store from './store.js';
import { loadSource, loadTopic } from './feeds.js';
import { h, icon, storyEl, badge, picture, markdown, ago } from './ui.js';
import { openDialog, closeDialog, setupDialogs, sortable, flip, animate } from './motion.js';
import * as ai from './explain.js';
import * as auth from './auth.js';
import { clear } from './db.js';

const $ = id => document.getElementById(id);
const feed = $('feed');
const stories = new Map();
const TITLES = { today: 'Today', foryou: 'For You', later: 'For Later' };
let tab = 'today', query = '', renderId = 0, user = null, abort, opened;

const toast = (() => {
  let timer;
  return text => {
    const el = $('toast');
    el.textContent = text;
    el.hidePopover?.(); el.showPopover?.();
    clearTimeout(timer);
    timer = setTimeout(() => el.hidePopover?.(), 3800);
  };
})();

const remember = list => { list.forEach(s => stories.set(s.id, s)); return list; };
const followed = () => SOURCES.filter(s => store.state.following.includes(s.id));
const enabled = () => store.state.sections.filter(s => s.on);

/* One item from each source in turn, so no single feed dominates. */
function interleave(lists) {
  const out = [], seen = new Set();
  for (let i = 0; lists.some(l => i < l.length); i++) {
    for (const l of lists) if (l[i] && !seen.has(l[i].id)) { seen.add(l[i].id); out.push(l[i]); }
  }
  return out;
}

/* Wait briefly for every feed, then show what has arrived. Late arrivals redraw quietly. */
async function settle(jobs, patience = 3500) {
  const id = renderId;
  const out = jobs.map(() => []);
  let waiting = true, late = false;
  const all = Promise.all(jobs.map((job, i) => job.then(items => {
    out[i] = remember(items);
    if (!waiting && items.length) late = true;
  }, () => {})));
  let timer;
  await Promise.race([all, new Promise(done => { timer = setTimeout(done, patience); })]);
  // With nothing to show yet, keep the skeleton until something lands.
  if (!out.some(l => l.length) && jobs.length) await Promise.race([all, Promise.any(jobs).catch(() => all)]);
  clearTimeout(timer);
  waiting = false;
  all.then(() => { if (late && id === renderId) render({ quiet: true }); });
  return [...out];
}

const sectionStories = async (section, force) => {
  if (section.custom) return (await settle([loadTopic(section, force)]))[0];
  return interleave(await settle(followed().filter(s => s.sections.includes(section.id)).map(s => loadSource(s, force))));
};

function emptyState(text, label, action) {
  return h('div', { class: 'empty' }, h('p', { text }), label && h('button', { class: 'btn', 'data-action': action, text: label }));
}

const block = (title, items, kind, layout) => items.length && h('section', { class: 'block' }, h('h3', { text: title }),
  h('div', { class: layout }, items.map((s, i) => storyEl(s, kind, i))));

async function render({ force = false, quiet = false } = {}) {
  const id = ++renderId;
  const current = () => id === renderId;
  $('viewTitle').textContent = query ? `Results for “${query}”` : TITLES[tab];
  if (!quiet) feed.replaceChildren(h('div', { class: 'skeleton tall' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }));
  feed.setAttribute('aria-busy', 'true');
  let nodes;

  if (query) {
    const q = query.toLowerCase();
    const match = s => `${s.title} ${s.summary} ${s.source}`.toLowerCase().includes(q);
    const local = [...new Map([...stories.values(), ...Object.values(store.state.saved)].map(s => [s.id, s])).values()].filter(match);
    const [remote] = await settle([loadTopic({ name: query }, force)]);
    const all = interleave([local, remote]);
    nodes = all.length ? [h('div', { class: 'grid' }, all.slice(0, 40).map((s, i) => storyEl(s, 'card', i)))]
      : [emptyState('Nothing matched. Try a shorter or broader word.')];
  } else if (tab === 'later') {
    const saved = remember(Object.values(store.state.saved).sort((a, b) => b.savedAt - a.savedAt));
    nodes = saved.length ? [h('div', { class: 'grid' }, saved.map((s, i) => storyEl(s, 'row', i)))]
      : [emptyState('Nothing saved yet. Tap the bookmark on any story and it waits for you here, even offline.', 'Browse Today', 'go-today')];
  } else if (tab === 'today') {
    const lists = await settle(followed().filter(s => s.id !== 'nasa-yt').map(s => loadSource(s, force)));
    const all = interleave(lists);
    const lead = all.find(s => s.image && s.sourceId.startsWith('bbc')) || all.find(s => s.image) || all[0];
    const rest = all.filter(s => s !== lead);
    const top = rest.filter(s => s.image || s.video || s.youtube).slice(0, 6);
    const now = rest.filter(s => !top.includes(s)).sort((a, b) => b.time - a.time).slice(0, 14);
    nodes = lead ? [storyEl(lead, 'lead'),
      h('div', { class: 'today-cols' },
        h('div', {}, block('Top stories', top, 'card', 'rail')),
        h('div', {}, block('Right now', now, 'row', 'list')))]
      : [emptyState(followed().length ? 'Stories could not load. Check your connection and try again.' : 'You are not following any source. Open the menu and switch one on.', 'Try again', 'refresh')];
  } else {
    const sections = enabled();
    const lists = await Promise.all(sections.map(s => sectionStories(s, force)));
    nodes = sections.map((s, i) => block(s.name, lists[i].slice(0, 6), 'card', 'grid')).filter(Boolean);
    if (!nodes.length) nodes = [emptyState(sections.length ? 'These sections have no stories right now. Follow more sources or try again.' : 'All sections are off. Switch some on to build your own front page.', 'Edit sections', 'drawer')];
  }
  if (!current()) return;
  // A background redraw should not replay entrances.
  nodes = nodes.filter(Boolean);
  if (quiet) nodes.forEach(n => [n, ...n.querySelectorAll('.enter')].forEach(el => el.classList.remove('enter')));
  feed.replaceChildren(...nodes);
  feed.removeAttribute('aria-busy');
}

function go(next) {
  const change = () => {
    tab = next; query = ''; $('search').hidden = true; $('q').value = '';
    const buttons = [...document.querySelectorAll('[data-tab]')];
    buttons.forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    document.querySelector('.tab-pill').style.transform = `translateX(${buttons.findIndex(b => b.dataset.tab === tab) * 100}%)`;
    scrollTo({ top: 0 });
    render();
  };
  change();
}

/* ---------- reader and explainer ---------- */
function player(s) {
  if (s.youtube) return h('iframe', { src: `https://www.youtube-nocookie.com/embed/${s.youtube}?autoplay=1&playsinline=1`, title: s.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: '' });
  return h('video', { src: s.video, controls: true, autoplay: true, playsinline: '' });
}

function hero(s, play) {
  if (play) return h('div', { class: 'media' }, player(s));
  if (s.video || s.youtube) return h('div', { class: 'media' }, s.image && picture(s.image, s.fallback, true),
    h('button', { class: 'play', 'data-action': 'play-here', 'aria-label': 'Play video' }, icon('play')));
  if (!s.image) return null;
  return h('div', { class: 'media photo' }, h('a', { href: s.full, target: '_blank', rel: 'noopener', 'aria-label': 'Open full-resolution image' }, picture(s.image, s.fallback, true)));
}

function actions(s, withExplain) {
  return h('div', { class: 'actions' },
    withExplain && h('button', { class: 'btn explain', 'data-action': 'explain' }, icon('spark'), 'Explain'),
    h('button', { class: 'btn', 'data-action': 'save', 'aria-pressed': String(Boolean(store.state.saved[s.id])) }, icon('mark'), h('span', { text: store.state.saved[s.id] ? 'Saved' : 'Save for later' })),
    s.url && h('a', { class: 'btn', href: s.url, target: '_blank', rel: 'noopener' }, icon('out'), 'Read original'));
}

function showSheet(s, nodes, origin) {
  abort?.abort();
  opened = s;
  const body = $('sheetBody');
  body.replaceChildren(...nodes.filter(Boolean));
  body.scrollTop = 0;
  const sheet = $('sheet');
  const wasOpen = sheet.open;
  openDialog(sheet);
  if (wasOpen || !origin) return;
  // Card to drawer: the picture travels from the card into the sheet.
  const target = body.querySelector('.media');
  const source = origin.querySelector('.media');
  if (!target || !source) return;
  const a = source.getBoundingClientRect();
  // Measured where the sheet will rest, not where its entrance starts.
  const panel = sheet.querySelector('.panel').getBoundingClientRect();
  const top = innerHeight - panel.height + target.offsetTop + 26;
  const width = body.clientWidth - 44;
  const ghost = source.cloneNode(true);
  ghost.querySelector('.play')?.remove();
  Object.assign(ghost.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', margin: 0, zIndex: 9, transformOrigin: '0 0', pointerEvents: 'none' });
  sheet.append(ghost);
  target.style.opacity = 0;
  const scale = width / a.width;
  animate(ghost, [{ transform: 'none' }, { transform: `translate(${panel.left + 22 - a.left}px, ${top - a.top}px) scale(${scale})` }],
    { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).then(() => { ghost.remove(); target.style.opacity = ''; });
}

function openStory(s, origin, play) {
  showSheet(s, [hero(s, play),
    h('h2', { text: s.title }),
    h('div', { class: 'meta' }, badge(s), h('span', { text: ago(s.time) })),
    s.summary && h('p', { class: 'dek', text: s.summary }),
    actions(s, true)], play ? null : origin);
}

async function openExplain(s) {
  const thread = h('div', { class: 'sheet-body', style: 'padding:0;overflow:visible' });
  showSheet(s, [h('h2', { text: s.title }), h('div', { class: 'meta' }, badge(s), h('span', { text: 'Explained by Gemini from the headline and excerpt. Check important facts.' })), thread, actions(s, false)]);
  abort = new AbortController();
  await answer(s, thread, '', '', abort.signal);
}

async function answer(s, thread, question, previous, signal) {
  const out = h('div', { class: 'answer streaming', 'aria-live': 'polite', 'aria-busy': 'true' });
  if (question) thread.append(h('p', { class: 'question', text: question }));
  thread.append(out);
  const show = text => markdown(out, text.split(/\n\s*\**FOLLOWUPS:?\**/i)[0]);
  let text = await ai.cached(s, question);
  if (signal.aborted) return;
  try {
    if (!text) {
      if (!ai.getKey()) {
        out.className = 'answer';
        out.replaceChildren(h('p', { text: 'Add your free Google AI Studio key to get explanations.' }), h('button', { class: 'btn primary', 'data-action': 'settings', text: 'Add API key' }));
        return;
      }
      if (!navigator.onLine) throw new Error('You are offline. Explanations you opened before still work.');
      text = await ai.explain(s, { question, previous, signal, onText: show });
    }
  } catch (e) {
    if (signal.aborted) return;
    out.className = 'answer';
    out.replaceChildren(h('p', { text: e instanceof TypeError ? 'Google could not be reached. Check your connection.' : e.message }),
      h('button', { class: 'btn', text: 'Try again', onclick: () => { out.previousElementSibling?.matches('.question') && out.previousElementSibling.remove(); out.remove(); answer(s, thread, question, previous, signal); } }));
    return;
  }
  if (signal.aborted) return;
  show(text);
  out.className = 'answer';
  out.removeAttribute('aria-busy');
  const questions = (text.split(/FOLLOWUPS:?\**/i)[1] || '').split('\n').map(q => q.replace(/^[\s\-*\d.)]+/, '').replace(/\*+$/, '').trim()).filter(q => q.length > 5).slice(0, 3);
  if (questions.length) {
    const chips = h('div', { class: 'chips' }, questions.map(q => h('button', { text: q, onclick: () => { chips.remove(); answer(s, thread, q, text, signal); } })));
    thread.append(chips);
  }
}

/* ---------- drawer ---------- */
function renderProfile() {
  const who = user
    ? [user.photoURL ? h('img', { class: 'avatar', src: user.photoURL, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'avatar', text: (user.displayName || '?')[0] }),
      h('div', { style: 'min-width:0' }, h('strong', { text: user.displayName || user.email }), h('button', { 'data-action': 'signout', text: 'Sign out' }))]
    : [h('span', { class: 'avatar', text: 'K' }), h('div', {}, h('strong', { text: 'Guest' }), h('button', { 'data-action': 'signin', text: 'Sign in with Google' }))];
  $('profile').replaceChildren(...who);
}

function toggle(label, checked, onchange) {
  return h('input', { type: 'checkbox', class: 'switch', role: 'switch', 'aria-label': label, checked, onchange });
}

function renderDrawer() {
  $('sectionList').replaceChildren(...store.state.sections.map(s => {
    const li = h('li', { 'data-id': s.id, class: s.on ? '' : 'off' },
      h('button', { class: 'grip', 'aria-label': `Reorder ${s.name}. Use arrow up and down.` }, icon('grip')),
      h('span', { class: 'name', text: s.name }),
      s.custom && h('button', { class: 'del', 'aria-label': `Delete ${s.name}`, onclick: () => { store.state.sections = store.state.sections.filter(x => x.id !== s.id); changed(); } }, icon('close')),
      toggle(`Show ${s.name}`, s.on, e => { s.on = e.target.checked; li.classList.toggle('off', !s.on); store.save(); refreshBehind(); }));
    return li;
  }));
  $('sourceList').replaceChildren(...SOURCES.map(src => h('li', { class: store.state.following.includes(src.id) ? '' : 'off' },
    h('span', { class: 'badge', style: `--c:${src.color}`, text: src.name }), h('span', { class: 'name' }),
    toggle(`Follow ${src.name}`, store.state.following.includes(src.id), e => {
      const set = new Set(store.state.following);
      e.target.checked ? set.add(src.id) : set.delete(src.id);
      store.state.following = [...set];
      e.target.closest('li').classList.toggle('off', !e.target.checked);
      store.save(); refreshBehind();
    }))));
}

let behind;
const refreshBehind = () => { clearTimeout(behind); behind = setTimeout(() => render({ quiet: true }), 350); };
const changed = () => { store.save(); renderDrawer(); refreshBehind(); };
const reorder = ids => { store.state.sections = ids.map(id => store.state.sections.find(s => s.id === id)); store.save(); refreshBehind(); };

/* ---------- events ---------- */
const openSettings = () => { $('key').value = ai.getKey(); $('model').value = ai.getModel(); openDialog($('settings')); };

function syncSaved(s) {
  const on = Boolean(store.state.saved[s.id]);
  document.querySelectorAll('[data-action=save]').forEach(b => {
    const card = b.closest('[data-id]');
    if (card ? card.dataset.id !== s.id : opened?.id !== s.id) return;
    b.setAttribute('aria-pressed', String(on));
    const label = b.querySelector('span');
    if (label) label.textContent = on ? 'Saved' : 'Save for later';
  });
}

document.addEventListener('click', async e => {
  const tabButton = e.target.closest('[data-tab]');
  if (tabButton) return go(tabButton.dataset.tab);
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const card = el.closest('.story');
  const s = card ? stories.get(card.dataset.id) : opened;
  switch (el.dataset.action) {
    case 'open': openStory(s, card); break;
    case 'play': openStory(s, card, true); break;
    case 'play-here': el.parentElement.replaceChildren(player(s)); break;
    case 'explain': openExplain(s); break;
    case 'save': {
      const on = store.toggleSaved(s);
      syncSaved(s);
      toast(on ? 'Saved for later' : 'Removed from For Later');
      if (tab === 'later' && !query) render({ quiet: true });
      break;
    }
    case 'drawer': renderDrawer(); openDialog($('drawer')); break;
    case 'settings': openSettings(); break;
    case 'refresh':
      animate(el, [{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
      render({ force: true, quiet: feed.querySelector('.story') !== null });
      break;
    case 'search': $('search').hidden = false; scrollTo({ top: 0 }); $('q').focus(); break;
    case 'search-close': go(tab); break;
    case 'go-today': go('today'); break;
    case 'signin':
      if (!auth.ready()) { toast(navigator.onLine ? 'Sign-in is still loading. Tap again in a moment.' : 'Sign-in needs a connection.'); startAuth(); break; }
      auth.signIn().catch(err => toast({
        'auth/unauthorized-domain': `Add ${location.hostname} to Firebase Authentication, Authorized domains.`,
        'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups and try again.',
        'auth/popup-closed-by-user': 'Sign-in was cancelled.'
      }[err.code] || `Sign-in failed (${err.code}).`));
      break;
    case 'signout': auth.signOut(); break;
    case 'clear-cache': await clear('explain'); toast('Saved explanations cleared'); break;
    case 'list-models':
      try {
        const models = await ai.listModels($('key').value.trim());
        $('models').replaceChildren(...models.map(m => h('option', { value: m })));
        $('modelHint').textContent = `Key works. ${models.length} models available.`;
      } catch (err) { $('modelHint').textContent = err.message; }
      break;
  }
});

$('settingsForm').addEventListener('submit', e => {
  e.preventDefault();
  try { ai.saveSettings($('key').value, $('model').value); }
  catch { return toast('This browser is blocking storage, so the key was not saved.'); }
  closeDialog($('settings'));
  toast('Settings saved');
  if ($('sheet').open && $('sheetBody').querySelector('[data-action=settings]')) openExplain(opened);
});

$('sheet').addEventListener('close', () => { abort?.abort(); $('sheetBody').replaceChildren(); });

$('addSection').addEventListener('submit', e => {
  e.preventDefault();
  const name = e.target.kw.value.trim();
  if (!name) return;
  if (store.state.sections.some(s => s.name.toLowerCase() === name.toLowerCase())) return toast('That section already exists');
  store.state.sections.push({ id: 'custom-' + Date.now(), name, on: true, custom: true });
  e.target.reset();
  changed();
});

sortable($('sectionList'), reorder);
$('sectionList').addEventListener('keydown', e => {
  const grip = e.target.closest('.grip');
  const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (!grip || !step) return;
  e.preventDefault();
  const list = $('sectionList'), row = grip.closest('li');
  const other = step < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!other) return;
  flip(list, () => list.insertBefore(other, step < 0 ? row.nextSibling : row));
  reorder([...list.children].map(li => li.dataset.id));
});

$('search').addEventListener('submit', e => { e.preventDefault(); query = $('q').value.trim(); $('q').blur(); render(); });

addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 90), { passive: true });
const network = () => { $('netstate').textContent = navigator.onLine ? '' : 'offline, showing saved stories'; };
addEventListener('offline', network);
addEventListener('online', () => { network(); startAuth(); render({ quiet: true }); });

function startAuth() {
  return auth.initAuth(next => {
    const switched = next?.uid !== user?.uid;
    user = next;
    renderProfile();
    if ($('drawer').open) renderDrawer();
    if (switched || next) render({ quiet: true });
  }, () => toast('Signed in. Cloud sync is off, so data stays on this device.')).catch(() => {});
}

$('dateline').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
network();
setupDialogs();
renderProfile();
await store.useProfile('guest');
render();
startAuth();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
