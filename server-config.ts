// Only this allowlist can cross the server/browser boundary.
// Keep the Firebase variable names compatible with existing installations.
export function readConfig(env: NodeJS.ProcessEnv) {
  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (!geminiKey) throw new Error("Set GEMINI_API_KEY in the server environment.");

  const firebaseWeb = {
    projectId: env.VITE_FIREBASE_PROJECT_ID?.trim(),
    apiKey: env.VITE_FIREBASE_API_KEY?.trim(),
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
    appId: env.VITE_FIREBASE_APP_ID?.trim(),
    databaseId: env.VITE_FIREBASE_DATABASE_ID?.trim() || "(default)",
  };

  for (const value of Object.values(firebaseWeb)) {
    if (!value) throw new Error("Missing required Firebase web settings.");
    if (value.includes(geminiKey) || /[\s{}"\\]/.test(value) || value.includes("PRIVATE KEY")) {
      throw new Error("Unsafe Firebase settings. Use separate public web and private Gemini keys.");
    }
  }

  return { geminiKey, firebaseWeb };
}
