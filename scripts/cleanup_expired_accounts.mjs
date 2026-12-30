/**
 * Dhihnius | ذِهْنيوس — Free Spark-Plan Expired Cloud Accounts Cleanup
 * Runs nightly via GitHub Actions (zero cost, no Blaze plan required).
 * Queries Firestore `dhihnius_users` where `expiresAt <= Timestamp.now()`
 * (matches collection name in js/auth.js), batch-deletes expired docs,
 * and safely deletes the corresponding Firebase Auth users.
 */
import admin from 'firebase-admin';

const COLLECTION_NAME = 'dhihnius_users';
const BATCH_LIMIT = 400;

async function main() {
  const rawSecret = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawSecret) {
    console.log('[Cleanup] FIREBASE_SERVICE_ACCOUNT_JSON not configured yet; skipping.');
    process.exit(0);
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawSecret);
  } catch (err) {
    console.error('[Cleanup] Invalid JSON in FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    process.exit(1);
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }

  const db = admin.firestore();
  const auth = admin.auth();
  const nowTs = admin.firestore.Timestamp.now();

  const snapshot = await db
    .collection(COLLECTION_NAME)
    .where('expiresAt', '<=', nowTs)
    .limit(BATCH_LIMIT)
    .get();

  if (snapshot.empty) {
    console.log(`[Cleanup] No expired accounts found in '${COLLECTION_NAME}'.`);
    process.exit(0);
  }

  const batch = db.batch();
  const uids = [];
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref);
    uids.push(doc.id);
  });

  await batch.commit();

  let authDeleted = 0;
  for (const uid of uids) {
    try {
      await auth.deleteUser(uid);
      authDeleted += 1;
    } catch (err) {
      if (err && err.code === 'auth/user-not-found') {
        // Already removed from Firebase Auth; ignore cleanly
      } else {
        console.warn(`[Cleanup] Could not delete Auth user ${uid}:`, err && err.message ? err.message : err);
      }
    }
  }

  console.log(`[Cleanup] Deleted ${uids.length} expired Firestore docs (${authDeleted} Auth users removed).`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[Cleanup] Fatal error:', err);
  process.exit(1);
});
