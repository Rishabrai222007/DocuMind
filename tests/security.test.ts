import assert from "node:assert/strict";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import express from "express";
import { createApi } from "../api";
import { readConfig } from "../server-config";
import { MAX_BYTES, MAX_FILES, MAX_QUESTION_LENGTH } from "../src/documentOptions";

const endpoints = ["process-document", "extract-actions", "synthesize-book", "chat"];

const settings = {
  GEMINI_API_KEY: "test-only-private-value",
  VITE_FIREBASE_PROJECT_ID: "demo-documind",
  VITE_FIREBASE_APP_ID: "demo-app",
  VITE_FIREBASE_AUTH_DOMAIN: "demo-documind.invalid",
  VITE_FIREBASE_API_KEY: "test-only-web-value",
};

test("only Firebase web settings are public", () => {
  const { firebaseWeb } = readConfig({ ...settings, VITE_EXTRA_SECRET: "private", SMTP_PASS: "private" });
  assert.deepEqual(firebaseWeb, {
    projectId: "demo-documind", appId: "demo-app", authDomain: "demo-documind.invalid",
    apiKey: "test-only-web-value", databaseId: "(default)",
  });
});

test("fails closed on missing settings, key reuse or pasted service credentials", () => {
  for (const key of Object.keys(settings)) {
    assert.throws(() => readConfig({ ...settings, [key]: "" }));
  }
  for (const key of [...Object.keys(settings), "VITE_FIREBASE_DATABASE_ID"]) {
    if (key === "GEMINI_API_KEY") continue;
    assert.throws(() => readConfig({ ...settings, [key]: settings.GEMINI_API_KEY }), /Unsafe/);
  }
  assert.throws(() => readConfig({ ...settings, VITE_FIREBASE_API_KEY: '{"type":"service_account"}' }), /Unsafe/);
});

function documents(contents = "%PDF-1.7\n", type = "application/pdf") {
  const data = new FormData();
  data.append("files", new Blob([contents], { type }), "example.pdf");
  return data;
}

// Test the complete HTTP and multipart path without sending files to external services.
async function fixture(t: TestContext) {
  const app = express();
  let generated = 0;
  app.use("/api", createApi(async token => {
    if (token === "invalid") throw new Error("sensitive auth error");
    return { uid: token, email_verified: token !== "unverified" };
  }, async request => {
    generated++;
    if (JSON.stringify(request.contents).includes("simulate-failure")) throw new Error("sensitive provider error");
    return "OK";
  }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const post = (route: string, body: FormData, user = "verified") =>
    fetch(`http://127.0.0.1:${address.port}/api/${route}`, {
      method: "POST", headers: user ? { Authorization: "Bearer " + user } : {}, body,
    });
  return { post, calls: () => generated };
}

test("all document endpoints require valid verified credentials before processing files", async t => {
  const { post, calls } = await fixture(t);
  for (const endpoint of endpoints) {
    for (const [identity, status] of [["", 401], ["invalid", 401], ["unverified", 403]] as const) {
      const response = await post(endpoint, documents(), identity);
      assert.equal(response.status, status);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.doesNotMatch(await response.text(), /sensitive/);
    }
  }
  assert.equal(calls(), 0);
});

test("retired verification endpoints are unavailable", async t => {
  const { post } = await fixture(t);
  for (const route of ["send-otp", "verify-otp"]) {
    assert.equal((await post(route, new FormData(), "")).status, 404);
  }
});

test("valid requests work on each route and provider errors are redacted", async t => {
  const { post, calls } = await fixture(t);
  for (const endpoint of endpoints) {
    const data = documents();
    data.append("question", "What is this?");
    data.append("language", "Hindi");
    data.append("tone", "Concise");
    const response = await post(endpoint, data);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { result: "OK" });
  }
  assert.equal(calls(), endpoints.length);
  const failed = documents();
  failed.append("question", "simulate-failure");
  const response = await post("chat", failed);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /sensitive/);
});

test("invalid, mixed, excessive and oversized files never reach the provider", async t => {
  const { post, calls } = await fixture(t);
  const mixed = documents();
  mixed.append("files", new Blob(["text"], { type: "text/plain" }), "text.txt");
  const many = documents();
  for (let i = 0; i < MAX_FILES; i++) {
    many.append("files", new Blob(["%PDF-"], { type: "application/pdf" }), i + ".pdf");
  }
  for (const data of [new FormData(), documents("wrong format"), mixed, many]) {
    assert.equal((await post("process-document", data)).status, 400);
  }
  const large = documents();
  large.append("files", new Blob([new Uint8Array(MAX_BYTES)], { type: "application/pdf" }), "large.pdf");
  assert.equal((await post("process-document", large)).status, 413);
  assert.equal(calls(), 0);
});

test("rejects missing or oversized questions and invalid output options", async t => {
  const { post, calls } = await fixture(t);
  for (const [key, value] of [["question", ""], ["question", "x".repeat(MAX_QUESTION_LENGTH + 1)],
                              ["tone", "unknown"], ["language", "unknown"]]) {
    const form = documents();
    if (key !== "question") form.append("question", "What is this?");
    form.append(key, value);
    assert.equal((await post("chat", form)).status, 400);
  }
  assert.equal(calls(), 0);
});

test("request limit is shared across endpoints and isolated by account", async t => {
  const { post, calls } = await fixture(t);
  for (let i = 0; i < 10; i++) assert.equal((await post("extract-actions", documents())).status, 200);
  assert.equal((await post("process-document", documents())).status, 429);
  assert.equal((await post("process-document", documents(), "other")).status, 200);
  assert.equal(calls(), 11);
});
