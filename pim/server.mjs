#!/usr/bin/env node
/**
 * Mock PIM: a separate REST API that stands in for a real product system (PIM, ERP,
 * commerce catalog). It knows nothing about dotCMS, and dotCMS knows nothing about it.
 *
 *   GET /api/products          all products (JSON)
 *   GET /api/products/:sku     one product (JSON), 404 if unknown
 *   GET /products/:sku         the PIM's own screen, where "Open in PIM" lands
 *
 * /api/* requires the header `x-api-key` (PIM_API_KEY). Only the app's server holds it,
 * so the browser and dotCMS never call this API directly. No dependencies.
 * The routes live in pim.mjs, which the Angular server also mounts when PIM_URL is not set.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPim } from './pim.mjs';

const PORT = Number(process.env.PIM_PORT || 4300);
const here = dirname(fileURLToPath(import.meta.url));
const pim = createPim(JSON.parse(readFileSync(join(here, 'products.json'), 'utf-8')), process.env.PIM_API_KEY || 'demo-pim-key');

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  console.log(`${new Date().toISOString()} ${req.method} ${url.pathname}`);
  if (!pim.handle(req, res, url.pathname)) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not found', endpoints: ['/api/products', '/api/products/:sku', '/products/:sku'] }));
  }
}).listen(PORT, () => console.log(`Mock PIM API on http://localhost:${PORT} (x-api-key required on /api/*)`));
