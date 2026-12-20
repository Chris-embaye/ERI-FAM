/**
 * Sign in by Student ID, without publishing anyone's e-mail address.
 *
 * Before this, the client resolved an ID to an e-mail by reading
 * studentLookup/{id} directly, so that collection had to be world-readable.
 * With 6-digit IDs that meant every pupil's e-mail could be harvested by
 * walking 900,000 ids. New IDs are far longer, but the short ones already
 * issued stay enumerable for as long as the collection is public.
 *
 * Here the lookup happens server-side and the e-mail never leaves the server:
 * the caller sends an ID and a password, and gets back a custom auth token
 * only if the password is right. studentLookup can then be closed to clients
 * entirely.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();
const db = getFirestore();

const ID_RE = /^ERI-(\d{6}|[A-Z2-9]{8})$/;
const MAX_TRIES = 8;           // per id, per window
const WINDOW_MS = 15 * 60e3;

/** Throttle by id so the password cannot be brute-forced through this door. */
async function checkRate(id) {
  const ref = db.collection('signinAttempts').doc(id);
  const now = Date.now();
  const snap = await ref.get();
  const d = snap.exists ? snap.data() : null;
  if (d && now - d.first < WINDOW_MS && d.count >= MAX_TRIES) {
    throw new HttpsError('resource-exhausted',
      'Too many attempts. Please wait 15 minutes and try again.');
  }
  if (!d || now - d.first >= WINDOW_MS) await ref.set({ first: now, count: 1 });
  else await ref.update({ count: FieldValue.increment(1) });
}

async function clearRate(id) {
  await db.collection('signinAttempts').doc(id).delete().catch(() => {});
}

exports.signInWithStudentId = onCall({ region: 'us-central1' }, async (req) => {
  const studentId = String(req.data?.studentId || '').trim().toUpperCase();
  const password  = String(req.data?.password  || '');

  if (!ID_RE.test(studentId)) throw new HttpsError('invalid-argument', 'That is not a valid Student ID.');
  if (password.length < 6)    throw new HttpsError('invalid-argument', 'Password is too short.');

  await checkRate(studentId);

  const snap = await db.collection('studentLookup').doc(studentId).get();
  /* Deliberately the same message whether the id is unknown or the password is
     wrong, so this cannot be used to discover which ids exist. */
  const wrong = () => new HttpsError('unauthenticated', 'Student ID or password is incorrect.');
  if (!snap.exists) throw wrong();

  const email = snap.data().email;
  if (!email) throw wrong();

  // Verify the password with Identity Toolkit. The e-mail stays on the server.
  const key = process.env.WEB_API_KEY;
  if (!key) throw new HttpsError('failed-precondition', 'Server is not configured.');
  const res = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + key,
    { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: false }) });

  if (!res.ok) throw wrong();
  const out = await res.json();
  if (!out.localId) throw wrong();

  await clearRate(studentId);
  return { token: await getAuth().createCustomToken(out.localId) };
});
