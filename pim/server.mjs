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
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PIM_PORT || 4300);
const API_KEY = process.env.PIM_API_KEY || 'demo-pim-key';
const here = dirname(fileURLToPath(import.meta.url));
const { _note, ...PRODUCTS } = JSON.parse(readFileSync(join(here, 'products.json'), 'utf-8'));

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body, null, 2));
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  console.log(`${new Date().toISOString()} ${req.method} ${url.pathname}`);

  if (parts[0] === 'api' && parts[1] === 'products') {
    if (req.headers['x-api-key'] !== API_KEY) return json(res, 401, { error: 'Missing or invalid x-api-key' });
    if (parts.length === 2) return json(res, 200, { source: 'PIM', count: Object.keys(PRODUCTS).length, products: Object.values(PRODUCTS) });
    const product = PRODUCTS[parts[2]];
    return product ? json(res, 200, { source: 'PIM', ...product }) : json(res, 404, { error: `SKU ${parts[2]} not found in the PIM` });
  }

  if (parts[0] === 'products' && parts[1]) {
    const p = PRODUCTS[parts[1]];
    res.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><title>PIM · ${esc(p?.name ?? 'Not found')}</title>
<body style="font-family:system-ui,sans-serif;margin:0;background:#f4f4f5;color:#18181b">
<header style="background:#0f766e;color:#fff;padding:14px 32px;font-weight:600">PIM (mock) · Product records</header>
<main style="padding:32px;max-width:760px">
${p ? `<p style="color:#71717a;margin:0">${esc(p.segment)} · ${esc(p.category)} · SKU ${esc(p.sku)}</p>
<h1 style="margin:6px 0 20px">${esc(p.name)}</h1>
<table style="border-collapse:collapse;width:100%;background:#fff">${p.specs.map((s) => `<tr><td style="padding:10px;border-bottom:1px solid #e4e4e7;color:#71717a">${esc(s.label)}</td><td style="padding:10px;border-bottom:1px solid #e4e4e7"><input value="${esc(s.value)}" style="width:100%;border:1px solid #d4d4d8;padding:6px"></td></tr>`).join('')}</table>
<p style="color:#71717a">The product team edits specs here. dotCMS only stores the SKU. Last synced from ERP: ${esc(p.lastSyncedFromErp)}</p>`
    : `<h1>SKU ${esc(parts[1])} not found</h1>`}
</main></body>`);
  }

  json(res, 404, { error: 'Not found', endpoints: ['/api/products', '/api/products/:sku', '/products/:sku'] });
}).listen(PORT, () => console.log(`Mock PIM API on http://localhost:${PORT} (x-api-key required on /api/*)`));
