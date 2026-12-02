import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { config } from 'dotenv';

import { createDotCMSClient } from '@dotcms/client';
import { DotCMSPageRequestParams, DotErrorPage } from '@dotcms/types';

import { createPim } from '../pim/pim.mjs';
import pimProducts from '../pim/products.json';

// Load environment variables from .env file
config();

/**
 * Angular SSR validates the incoming `host` header against an allowlist (SSRF protection).
 * `*.amplifyapp.com` covers the AWS Amplify branch domains (amplify/compute-entry.cjs puts the
 * CloudFront host into `host`). Add a custom domain with `NG_ALLOWED_HOSTS` (comma separated).
 * @see https://angular.dev/best-practices/security#preventing-server-side-request-forgery-ssrf
 */
process.env['NG_ALLOWED_HOSTS'] = ['localhost', '*.amplifyapp.com', process.env['NG_ALLOWED_HOSTS']]
  .filter(Boolean)
  .join(',');

const DOTCMS_URL = (process.env['DOTCMS_URL'] || 'http://localhost:8080').replace(/\/$/, '');

const getClient = () => {
  const authToken = process.env['DOTCMS_AUTH_TOKEN'];
  if (!authToken) {
    throw new Error('DOTCMS_AUTH_TOKEN environment variable is required');
  }

  return createDotCMSClient({
    dotcmsUrl: DOTCMS_URL,
    authToken,
    siteId: process.env['DOTCMS_SITE_ID'] || 'YOUR_SITE_ID',
    logLevel: process.env['NODE_ENV'] === 'production' ? 'default' : 'verbose',
  });
};

const browserDistFolder = join(import.meta.dirname, '../browser');

/**
 * APP_ROLE decides how this same Angular build behaves:
 *  - public:  the visitor-facing site. Never framed, only published (LIVE) content.
 *  - preview: the instance the dotCMS editor (UVE) loads. Only dotAdmin may frame it.
 * In both roles the dotCMS token stays here on the server and the browser never sees it.
 */
const ROLE: 'public' | 'preview' = process.env['APP_ROLE'] === 'preview' ? 'preview' : 'public';
// Origin of dotAdmin as the editor's browser sees it (usually the same as DOTCMS_URL).
const DOTCMS_ADMIN_ORIGIN = process.env['DOTCMS_ADMIN_ORIGIN'] || new URL(DOTCMS_URL).origin;

const app = express();
app.use(express.json());
const angularApp = new AngularNodeAppEngine();

// Who may put this site in an iframe. Public: nobody (clickjacking protection).
// Preview: only the dotCMS admin, so the editor works and nobody else can frame drafts.
app.use((_req, res, next) => {
  const ancestors = ROLE === 'preview' ? `'self' ${DOTCMS_ADMIN_ORIGIN}` : `'self'`;
  res.setHeader('Content-Security-Policy', `frame-ancestors ${ancestors}`);
  if (ROLE === 'public') res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.get('/data/role', (_req, res) => res.json({ role: ROLE }));

/**
 * PIM: a REST API that dotCMS knows nothing about. Only this server calls it, with an API key
 * the browser never sees, and returns its JSON to the app. dotCMS only stores a placeholder with
 * the SKU. With PIM_URL it is a separate service (pim/server.mjs, :4300 in the lab); without it,
 * the same mock is mounted here under /pim, so one deployment (e.g. one Amplify app) is enough.
 */
const PIM_URL = process.env['PIM_URL']?.replace(/\/$/, '');
const PIM_API_KEY = process.env['PIM_API_KEY'] || 'demo-pim-key';
const pim = PIM_URL ? null : createPim(pimProducts, PIM_API_KEY);
if (pim) {
  app.use('/pim', (req, res, next) => (pim.handle(req, res, req.path) ? undefined : next()));
}
app.get('/data/pim/:sku', async (req, res) => {
  // The dotCMS edit form (custom field "PIM preview") reads this too, from the admin origin.
  res.setHeader('Access-Control-Allow-Origin', DOTCMS_ADMIN_ORIGIN);
  const sku = req.params['sku'];
  if (pim) {
    const product = pim.find(sku);
    return product
      ? res.json({ source: 'PIM', ...product })
      : res.status(404).json({ error: `SKU ${sku} not found in the PIM` });
  }
  try {
    const upstream = await fetch(`${PIM_URL}/api/products/${encodeURIComponent(sku)}`, {
      headers: { 'x-api-key': PIM_API_KEY },
    });
    return res.status(upstream.status).json(await upstream.json());
  } catch {
    return res.status(502).json({ error: 'The PIM is not reachable' });
  }
});
// "Open in PIM" lands on the PIM's own screen.
app.get('/pim-mock/:sku', (req, res) =>
  res.redirect(`${PIM_URL ?? '/pim'}/products/${encodeURIComponent(req.params['sku'])}`),
);

/**
 * Asset proxy: images and files (/dA, /contentAsset) are served from this origin.
 * The browser never talks to dotCMS directly, and the app is portable across
 * environments by changing DOTCMS_URL only. Assets are public (LIVE) content,
 * so this proxy sends no token.
 */
app.get(['/dA/{*path}', '/contentAsset/{*path}'], async (req, res) => {
  try {
    const upstream = await fetch(`${DOTCMS_URL}${req.originalUrl}`);
    res.status(upstream.status);
    for (const h of ['content-type', 'cache-control', 'last-modified', 'etag']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    res.status(502).end();
  }
});

/**
 * Page proxy. The browser sends a URL and, at most, a language. Everything else
 * (mode, publishDate, variantName, personas...) is ignored and the request is
 * always LIVE. A read token in dotCMS can also read drafts when asked for
 * PREVIEW/EDIT mode, so this filter is what keeps drafts off the public site.
 * In the editor the draft does not come from here: UVE sends it to the app.
 */
const ALLOWED_PARAMS = ['languageId'] as const;
app.post('/data/page', async (req: express.Request, res: express.Response) => {
  const { url, params = {} } = (req.body ?? {}) as { url?: string; params?: Record<string, unknown> };
  if (!url || typeof url !== 'string' || !url.startsWith('/')) {
    return res.status(400).json({ error: 'Missing or invalid "url"' });
  }
  const dropped = Object.keys(params).filter((k) => !(ALLOWED_PARAMS as readonly string[]).includes(k));
  if (dropped.length) console.warn(`[${ROLE}] /data/page ignored params: ${dropped.join(', ')}`);
  const safeParams: DotCMSPageRequestParams = { mode: 'LIVE' } as DotCMSPageRequestParams;
  if (typeof params['languageId'] === 'number' || typeof params['languageId'] === 'string') {
    (safeParams as Record<string, unknown>)['languageId'] = params['languageId'];
  }

  try {
    const response = await getClient().page.get(url, safeParams);
    return res.json(response);
  } catch (error) {
    // DotErrorPage carries the dotCMS status itself (404 for a page that doesn't exist); httpError is optional.
    if (error instanceof DotErrorPage) {
      const status = error.status || error.httpError?.status || 500;
      return res.status(status).json({ error: status === 404 ? 'Page not found' : 'Page not available' });
    }
    console.error(`[${ROLE}] /data/page failed:`, (error as Error).message);
    return res.status(500).json({ error: 'Page not available' });
  }
});

/**
 * Top menu. The dotCMS Navigation API lists the published pages and folders marked "Show on Menu",
 * so editors decide what appears in it. Same server-side token as /data/page; the browser only
 * gets titles and links. Folders come back with the pages inside them.
 */
type NavLink = { title: string; href: string; children?: NavLink[] };
app.get('/data/nav', async (_req, res) => {
  try {
    // REST call instead of client.nav.get(): the SDK doesn't send host_id, and without it dotCMS
    // returns the default site's menu instead of this one.
    const siteId = process.env['DOTCMS_SITE_ID'] ?? '';
    const upstream = await fetch(`${DOTCMS_URL}/api/v1/nav/?depth=3&languageId=1&host_id=${encodeURIComponent(siteId)}`, {
      headers: { Authorization: `Bearer ${process.env['DOTCMS_AUTH_TOKEN']}` },
    });
    if (!upstream.ok) throw new Error(`Navigation API ${upstream.status}`);
    const root = (await upstream.json()).entity as { children?: { type: string; title: string; href: string; order?: number; children?: unknown[] }[] };
    const toLink = (item: { type: string; title: string; href: string; children?: unknown[] }): NavLink | null => {
      if (item.type !== 'folder') return { title: item.title, href: item.href.replace(/\/index$/, '/') };
      const children = [...((item.children ?? []) as (typeof item & { order?: number })[])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(toLink).filter((l): l is NavLink => !!l);
      return children.length ? { title: item.title, href: children[0].href, children } : null;
    };
    res.setHeader('Cache-Control', 'public, max-age=60');
    // Editors set the order with "Sort Order" on each page or folder.
    const byOrder = (a: { order?: number }, b: { order?: number }) => (a.order ?? 0) - (b.order ?? 0);
    return res.json([...(root?.children ?? [])].sort(byOrder).map(toLink).filter(Boolean));
  } catch (error) {
    console.error(`[${ROLE}] /data/nav failed:`, (error as Error).message);
    return res.json([]);
  }
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  })
);

/**
 * Handle all other requests by rendering the Angular application.
 *
 * The Express `app` is passed through as the SSR request context so that, while
 * rendering on the server, the app's relative API calls (e.g. `/data/page`) can
 * be dispatched back through this same Express instance in-process instead of
 * over the network. This avoids the SSR self-fetch round-tripping through the
 * public (proxy) host — which is unreachable on Vercel, where the function is
 * invoked directly and never calls `app.listen()`. The dotCMS auth token stays
 * server-side: only the `/data/page` handler ever reads it.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req, { app })
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/**
 * Start the server if this module is the main entry point.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port} (APP_ROLE=${ROLE})`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
export default app;
