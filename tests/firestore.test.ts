import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeApp, deleteApp } from "firebase/app";
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore,
  orderBy, query, serverTimestamp, setDoc, setLogLevel, updateDoc,
} from "firebase/firestore";

// Use a demo project and loopback only. Never run this against deployed data.
test("only verified owners can save, read and delete valid analyses", async t => {
  setLogLevel("silent");
  const port = Number(process.env.FIRESTORE_EMULATOR_PORT || 8080);
  const client = (uid?: string, verified = true) => {
    const app = initializeApp({ projectId: "demo-documind" }, `${uid}-${verified}`);
    t.after(() => deleteApp(app));
    const db = getFirestore(app);
    connectFirestoreEmulator(db, "127.0.0.1", port, uid
      ? { mockUserToken: { sub: uid, email_verified: verified } } : {});
    return db;
  };
  const owner = client("owner");
  const path = "users/owner/analyses";
  const ref = doc(collection(owner, path));
  const analysis = {
    userId: "owner", filenames: ["sample.pdf"], summary: "Sample", tasks: "", createdAt: serverTimestamp(),
  };
  const denied = { code: "permission-denied" };
  await setDoc(ref, analysis);
  assert.equal((await getDoc(ref)).data()?.summary, "Sample");
  assert.ok((await getDocs(query(collection(owner, path), orderBy("createdAt", "desc")))).size >= 1);
  for (const other of [client(), client("owner", false), client("another")]) {
    await assert.rejects(getDoc(doc(other, ref.path)), denied);
    await assert.rejects(getDocs(collection(other, path)), denied);
    await assert.rejects(deleteDoc(doc(other, ref.path)), denied);
    await assert.rejects(setDoc(doc(collection(other, path)), analysis), denied);
  }
  await assert.rejects(setDoc(doc(owner, "users/owner"), { uid: "owner" }), denied);
  await assert.rejects(updateDoc(ref, { userId: "another" }), denied);
  for (const invalid of [{ filenames: ["ok.pdf", 123] }, { email: "unexpected" },
                         { userId: "another" }, { createdAt: "yesterday" }]) {
    await assert.rejects(setDoc(doc(collection(owner, path)), { ...analysis, ...invalid }), denied);
  }
  await deleteDoc(ref);
  assert.equal((await getDoc(ref)).exists(), false);
});
