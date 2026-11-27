/**
 * AWS Amplify Hosting compute entry point. Adapted from Nicolas Molina's Angular SSR on Amplify
 * spike (github.com/nicobytes/dotcms-ng-ssr-amplify).
 *
 * Amplify requires the compute to listen on port 3000. Angular's server.mjs only calls listen()
 * when it is the main module, so this wrapper imports the Express app and serves it. It also:
 *  1. Loads the .env bundled next to it: amplify.yml writes the console's environment variables
 *     there at build time, because Amplify does not pass them to the compute of non-Next.js apps.
 *  2. Promotes x-forwarded-host to host and drops x-forwarded-*, so Angular's host allowlist sees
 *     the public *.amplifyapp.com host behind CloudFront.
 */
const http = require('node:http');
const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch {
  // No .env bundled: rely on the process environment.
}
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const PORT = Number(process.env.PORT) || 3000;
const appPromise = import(path.join(__dirname, 'server', 'server.mjs'));

const server = http.createServer(async (req, res) => {
  const forwardedHost = req.headers['x-forwarded-host'];
  if (forwardedHost) {
    req.headers.host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  }
  for (const name of Object.keys(req.headers)) {
    if (name.startsWith('x-forwarded-')) delete req.headers[name];
  }

  try {
    const { default: app } = await appPromise;
    app(req, res);
  } catch (error) {
    console.error('SSR bootstrap failed', error);
    res.statusCode = 500;
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`Angular SSR (Amplify compute) listening on port ${PORT}`));
