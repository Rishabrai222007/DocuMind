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

Set the Firebase web settings before running `npm run build`. At runtime, supply the matching `VITE_FIREBASE_PROJECT_ID` and the server-only `GEMINI_API_KEY`. Start the Node service with `npm start` behind HTTPS. The default port is 3000 and can be changed with `PORT`. Only `dist/client` contains public files. Keep `dist/server.js` private.

The server verifies Firebase ID tokens before accepting document uploads. It limits each verified account to 10 requests per minute and allows three uploads or model calls in progress per instance. Configure shared rate limits at the gateway for multi-instance deployments.

## Data handling

Each analysis or question sends the selected files to the server and Gemini. DocuMind processes uploads in memory. The optional cloud library stores filenames, summaries, extracted tasks, owner ID and save time in Firestore. Saved results may contain sensitive text. Original files must be uploaded again for new questions.

## Verification

- `npm run lint` checks TypeScript. `npm test` runs local HTTP tests with simulated identity and Gemini services.
- `npm audit` checks the dependency versions in the lockfile.
- To check the rules, run the Firestore emulator on loopback with project ID `demo-documind` and `firestore.rules` loaded. Run `node --import tsx --test tests/firestore.test.ts`. The default emulator port is 8080. Set `FIRESTORE_EMULATOR_PORT` to use a different local port.
