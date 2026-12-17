import express from "express";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import dotenv from "dotenv";
import { createApi } from "./api";
import { readConfig } from "./server-config";

const development = process.argv.includes("--dev") && process.env.NODE_ENV !== "production";
if (development) dotenv.config({ path: [".env.local", ".env"], quiet: true });
const { geminiKey, firebaseWeb } = readConfig(process.env);
if (!development && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error("Firebase Auth emulator must be disabled in production.");
}

const auth = getAuth(initializeApp({ projectId: firebaseWeb.projectId }));
const ai = new GoogleGenAI({ apiKey: geminiKey, httpOptions: { timeout: 60_000 } });

async function generate(request: GenerateContentParameters) {
  for (let attempt = 0; ; attempt++) {
    try {
      return (await ai.models.generateContent(request)).text || "";
    } catch (error) {
      if (attempt >= 2 || (error as { status?: number })?.status !== 503) throw error;
      await sleep(2000 * 2 ** attempt);
    }
  }
}

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  if (!development) {
    res.set("Content-Security-Policy", "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://apis.google.com");
  }
  next();
});
app.get("/api/firebase-config", (_req, res) => {
  res.set("Cache-Control", "no-store").json(firebaseWeb);
});
app.use("/api", createApi(token => auth.verifyIdToken(token), generate));

if (development) {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
} else {
  // Serve only the app entry point and Vite's hashed scripts and styles.
  const client = path.resolve("dist");
  app.get(["/", "/index.html"], (_req, res) => res.sendFile(path.join(client, "index.html")));
  app.get(/^\/assets\/[\w-]+-[\w-]{8}\.(js|css)$/, (req, res) => {
    res.sendFile(req.path.slice(1), { root: client });
  });
  app.use((_req, res) => res.sendStatus(404));
}

const handleError: express.ErrorRequestHandler = (_error, _req, res, _next) => {
  if (res.headersSent) return res.end();
  res.status(500).json({ error: "Request failed." });
};
app.use(handleError);
const port = Number(process.env.PORT || 3000);
app.listen(port, development ? "127.0.0.1" : "0.0.0.0", () => {
  console.log(`DocuMind listening on port ${port}`);
});
