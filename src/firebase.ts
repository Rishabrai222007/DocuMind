import { initializeApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export let auth: Auth;
export let db: Firestore;

export async function initializeFirebase() {
  const response = await fetch('/api/firebase-config', { cache: 'no-store', redirect: 'error' });
  if (!response.ok) throw new Error('Firebase settings unavailable.');
  const { databaseId, ...config } = await response.json();
  const app = initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app, databaseId);
}
