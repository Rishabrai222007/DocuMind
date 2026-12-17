import express from "express";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import dotenv from "dotenv";
import { createApi } from "./api";

dotenv.config({ path: [".env.local", ".env"], quiet: true });
const development = process.argv.includes("--dev");
const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
const apiKey = process.env.GEMINI_API_KEY;
if (!projectId || !apiKey) throw new Error("Set the Firebase project ID and server Gemini key before starting.");
if (!development && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error("Firebase Auth emulator must be disabled in production.");
}

const auth = getAuth(initializeApp({ projectId }));
const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 60_000 } });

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
  next();
});
app.use("/api", createApi(token => auth.verifyIdToken(token), generate));

if (development) {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
} else {
  const client = path.resolve("dist/client");
  app.use(express.static(client));
  app.get("*", (req, res) => {
    if (path.extname(req.path) || req.path.includes("/.")) return res.sendStatus(404);
    res.sendFile(path.join(client, "index.html"));
  });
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
