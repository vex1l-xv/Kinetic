/* Per-profile preferences and bookmarks: "guest", or the signed-in user's id. */
import { get, set } from './db.js';
import { SECTIONS, SOURCES } from './config.js';

const blank = () => ({
  sections: SECTIONS.map(s => ({ ...s })),
  following: SOURCES.map(s => s.id),
  saved: {},     // id -> story with savedAt
  removed: {},   // id -> time it was un-saved, so sync does not bring it back
  prefsAt: 0
});

export let state = blank();
export let profileId = 'guest';
let onSave = () => {};
export const onChange = fn => { onSave = fn; };

export function merge(a, b) {
  const newer = (b.prefsAt || 0) > (a.prefsAt || 0) ? b : a;
  const removed = { ...a.removed };
  for (const [id, t] of Object.entries(b.removed || {})) removed[id] = Math.max(t, removed[id] || 0);
  const saved = {};
  for (const [id, s] of [...Object.entries(a.saved || {}), ...Object.entries(b.saved || {})]) {
    if (s.savedAt > (removed[id] || 0)) saved[id] = s;
  }
  return { sections: newer.sections, following: newer.following, saved, removed, prefsAt: newer.prefsAt };
}

export async function useProfile(id) {
  const stored = await get('profiles', id);
  let next = { ...blank(), ...stored };
  // First sign-in on this device adopts what was done as a guest, once.
  if (id !== 'guest') {
    const guest = await get('profiles', 'guest');
    if (guest && !guest.adopted) {
      next = merge(next, guest);
      await set('profiles', 'guest', { ...blank(), adopted: true });
    }
  }
  profileId = id;
  state = next;
  await set('profiles', id, state);
}

export async function replace(next) {
  state = next;
  await set('profiles', profileId, state);
}

export function save(prefsChanged = true) {
  if (prefsChanged) state.prefsAt = Date.now();
  set('profiles', profileId, state);
  onSave();
}

export function toggleSaved(story) {
  if (state.saved[story.id]) {
    delete state.saved[story.id];
    state.removed[story.id] = Date.now();
  } else {
    state.saved[story.id] = { ...story, savedAt: Date.now() };
    delete state.removed[story.id];
  }
  save(false);
  return Boolean(state.saved[story.id]);
}
