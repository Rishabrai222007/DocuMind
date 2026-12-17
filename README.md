# DocuMind

DocuMind uses Google Gemini to summarize documents, answer questions, extract tasks and create a book from a set of files. It accepts up to 10 PDFs, JPEGs, PNGs or WebP images totaling 25 MiB per request.

## Local setup

1. Install Node.js 22.12 or later and run `npm ci --ignore-scripts`.
2. Copy `.env.example` to `.env.local`. Use the web app settings from your Firebase project for the `VITE_FIREBASE_*` fields. Specify the database ID for a named Firestore database. Leave it blank for the default database.
3. Set `GEMINI_API_KEY` to a separate server key restricted to the Gemini API. Keep it out of source control and all `VITE_*` variables. Firebase web settings are included in the browser bundle. [Restrict the web key to Firebase APIs](https://firebase.google.com/docs/projects/api-keys).
4. Enable Google and Email/Password sign-in in Firebase Authentication. Add the local and deployed hosts to the authorized domains as appropriate. Configure the email verification template.
5. Create a Firestore database and publish the rules in `firestore.rules` to the selected database. Review any existing rules first if other apps share the database.
6. Run `npm run dev` and open http://127.0.0.1:3000. Email users must follow the verification link and sign in again. Signing in with an unverified email requests a new link.

## Deployment

Use a Node.js host with HTTPS. Static hosting alone cannot run the authenticated API.

1. Build from source with `npm ci --ignore-scripts` and `npm run build`. The build requires no credentials. Skip this step if you already have the compiled deployment ZIP.
2. Deploy only `build/server.js`, `dist/`, `package.json` and `package-lock.json`. Keep the server bundle private. Exclude `.git`, environment files, credential files and source maps. For a prebuilt deployment, install dependencies with `npm ci --omit=dev --ignore-scripts`.
3. In your host's runtime settings, set `NODE_ENV=production`, `GEMINI_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_APP_ID` and optionally `VITE_FIREBASE_DATABASE_ID`. Production reads these from the environment. Only the five public Firebase settings are sent to the browser. Never use a service account or Gemini key as a Firebase web setting.
4. Check the Firebase web key’s API restrictions, authorize the deployed domain in Firebase Authentication and publish `firestore.rules` for the correct database. If any historical key was used for Gemini, rotate it before launch.
5. Start with `npm start`. The default port is 3000 and can be changed with `PORT`. Only the contents of `dist/` are public assets.

The server verifies Firebase ID tokens before accepting document uploads. It limits each verified account to 10 requests per minute and allows three uploads or model calls in progress per instance. Configure shared rate limits at the gateway for multi-instance deployments.

## Data handling

Each analysis or question sends the selected files to the server and Gemini. DocuMind processes uploads in memory. The optional cloud library stores filenames, summaries, extracted tasks, owner ID and save time in Firestore. Saved results may contain sensitive text. Original files must be uploaded again for new questions.

## Verification

- `npm run lint` checks TypeScript. `npm test` runs local HTTP tests with simulated identity and Gemini services.
- `npm audit` checks the dependency versions in the lockfile.
- To check the rules, run the Firestore emulator on loopback with project ID `demo-documind` and `firestore.rules` loaded. Run `node --import tsx --test tests/firestore.test.ts`. The default emulator port is 8080. Set `FIRESTORE_EMULATOR_PORT` to use a different local port.
