/* ============================================================
   Firebase backend (Auth + Firestore), same project & data
   structure as the previous version, so existing data carries over:
   users/{uid}/{collection}/{doc}  and  users/{uid}/settings/general
   ============================================================ */
import {
  initializeApp,
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, sendPasswordResetEmail,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, addDoc, setDoc, updateDoc, deleteDoc, getDocs,
  serverTimestamp, writeBatch,
} from './vendor/firebase.js'; // Firebase SDK 10.12.2, bundled locally
import { FIREBASE_CONFIG } from './config.js';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

let uid = null;
const colRef = (name) => collection(db, 'users', uid, name);
const docRef = (name, id) => doc(db, 'users', uid, name, id);
const settingsRef = () => doc(db, 'users', uid, 'settings', 'general');

const snapToList = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));

export default {
  name: 'firebase',
  onAuth(cb) {
    onAuthStateChanged(auth, (user) => {
      uid = user ? user.uid : null;
      cb(user ? { uid: user.uid, email: user.email || user.displayName || '' } : null);
    });
  },
  signIn: (email, pass) => signInWithEmailAndPassword(auth, email, pass),
  signUp: (email, pass) => createUserWithEmailAndPassword(auth, email, pass),
  resetPassword: (email) => sendPasswordResetEmail(auth, email),
  async google() {
    const provider = new GoogleAuthProvider();
    try { await signInWithPopup(auth, provider); }
    catch (e) {
      // installed PWAs (iOS especially) often block popups → fall back to redirect
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
        await signInWithRedirect(auth, provider);
      } else throw e;
    }
  },
  signOut: () => signOut(auth),

  watch(name, cb, onError) {
    return onSnapshot(colRef(name), { includeMetadataChanges: false }, snap => cb(snapToList(snap)), onError);
  },
  watchSettings(cb, onError) {
    return onSnapshot(settingsRef(), snap => cb(snap.exists() ? snap.data() : null), onError);
  },
  async add(name, data) {
    const now = serverTimestamp();
    const ref = await addDoc(colRef(name), { ...clean(data), createdAt: now, updatedAt: now });
    return ref.id;
  },
  set(name, id, data) {
    const now = serverTimestamp();
    return setDoc(docRef(name, id), { ...clean(data), createdAt: now, updatedAt: now });
  },
  update(name, id, data) {
    return updateDoc(docRef(name, id), { ...clean(data), updatedAt: serverTimestamp() });
  },
  remove: (name, id) => deleteDoc(docRef(name, id)),
  saveSettings: (s) => setDoc(settingsRef(), clean(s), { merge: true }),

  /** Write many docs; optionally wipe the collections first. Batched (≤450 ops per commit). */
  async bulk(collections, { wipe = false } = {}) {
    const ops = [];
    for (const [name, docs] of Object.entries(collections)) {
      if (wipe) {
        const existing = await getDocs(colRef(name));
        existing.forEach(d => ops.push(b => b.delete(d.ref)));
      }
      for (const d of docs || []) {
        const { id, createdAt, updatedAt, ...data } = d;
        const ref = id ? docRef(name, String(id)) : doc(colRef(name));
        ops.push(b => b.set(ref, { ...clean(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      }
    }
    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(db);
      ops.slice(i, i + 450).forEach(op => op(batch));
      await batch.commit();
    }
  },
};
