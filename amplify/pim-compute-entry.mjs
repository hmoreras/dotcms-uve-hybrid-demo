// AWS Amplify compute entry for the standalone mock PIM (APP_ROLE=pim). Amplify routes traffic to
// port 3000, so the PIM listens there; the routes and data live in server.mjs, pim.mjs, products.json.
import { readFileSync } from 'node:fs';

try {
  process.loadEnvFile(new URL('./.env', import.meta.url));
} catch {
  // No .env bundled: rely on the process environment.
}
process.env.PIM_PORT = process.env.PORT || '3000';
readFileSync(new URL('./products.json', import.meta.url)); // fail fast if the data was not bundled
await import('./server.mjs');
