/* Google sign-in. The SDK is loaded lazily so the app still starts offline. */
import { firebaseConfig, FIREBASE_SDK } from './config.js';
import * as store from './store.js';

let auth, lib, fire, db, timer, starting;

export function initAuth(onUser, onError) {
  starting ||= (async () => {
    const [app, authLib] = await Promise.all([
      import(`${FIREBASE_SDK}/firebase-app.js`),
      import(`${FIREBASE_SDK}/firebase-auth.js`)
    ]);
    lib = authLib;
    const instance = app.initializeApp(firebaseConfig);
    auth = lib.getAuth(instance);
    lib.onAuthStateChanged(auth, async user => {
      clearTimeout(timer);
      await store.useProfile(user ? user.uid : 'guest');
      onUser(user);
      if (user && await pull(instance, user.uid, onError)) onUser(user);
    });
  })().catch(e => { starting = null; throw e; });
  return starting;
}

/* Optional cloud sync. Works once Firestore is enabled (see README). */
async function pull(instance, uid, onError) {
  try {
    fire ||= await import(`${FIREBASE_SDK}/firebase-firestore.js`);
    db ||= fire.getFirestore(instance);
    const snap = await fire.getDoc(fire.doc(db, 'users', uid));
    if (snap.exists()) await store.replace(store.merge(store.state, JSON.parse(snap.data().json)));
    store.onChange(push);
    push();
    return true;
  } catch (e) {
    console.info('Cloud sync is off:', e.code || e.message);
    store.onChange(() => {});
    onError?.();
    return false;
  }
}

function push() {
  clearTimeout(timer);
  const user = auth?.currentUser;
  if (!user || user.uid !== store.profileId) return;
  const json = JSON.stringify(store.state);
  timer = setTimeout(() => fire.setDoc(fire.doc(db, 'users', user.uid), { json, updated: Date.now() }).catch(() => {}), 1200);
}

export const ready = () => Boolean(auth);

/* Must be called straight from a click, or the browser blocks the popup. */
export function signIn() {
  return lib.signInWithPopup(auth, new lib.GoogleAuthProvider());
}
export const signOut = () => lib.signOut(auth);
