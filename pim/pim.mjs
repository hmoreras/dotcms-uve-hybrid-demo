/**
 * Mock PIM logic, shared by the standalone server (pim/server.mjs, :4300 in the lab) and by the
 * Angular server when no PIM_URL is set (one service per Amplify app). No dependencies.
 *
 *   GET {base}/api/products          all products (JSON), needs x-api-key
 *   GET {base}/api/products/:sku     one product (JSON), needs x-api-key, 404 if unknown
 *   GET {base}/products/:sku         the PIM's own screen, where "Open in PIM" lands
 */

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body, null, 2));
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `data` is pim/products.json as parsed JSON. */
export function createPim(data, apiKey) {
  const { _note, ...products } = data;

  const find = (sku) => products[sku];

  /** Handles a request whose path is already relative to the PIM base. Returns false if not a PIM route. */
  const handle = (req, res, path) => {
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);

    if (parts[0] === 'api' && parts[1] === 'products') {
      if (req.headers['x-api-key'] !== apiKey) return json(res, 401, { error: 'Missing or invalid x-api-key' }), true;
      if (parts.length === 2) return json(res, 200, { source: 'PIM', count: Object.keys(products).length, products: Object.values(products) }), true;
      const product = find(parts[2]);
      return (product ? json(res, 200, { source: 'PIM', ...product }) : json(res, 404, { error: `SKU ${parts[2]} not found in the PIM` })), true;
    }

    if (parts[0] === 'products' && parts[1]) {
      const p = find(parts[1]);
      res.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>PIM · ${esc(p?.name ?? 'Not found')}</title>
<body style="font-family:system-ui,sans-serif;margin:0;background:#f4f4f5;color:#18181b">
<header style="background:#0f766e;color:#fff;padding:14px 32px;font-weight:600">PIM (mock) · Product records</header>
<main style="padding:32px;max-width:760px">
${p ? `<p style="color:#71717a;margin:0">${esc(p.segment)} · ${esc(p.category)} · SKU ${esc(p.sku)}</p>
<h1 style="margin:6px 0 20px">${esc(p.name)}</h1>
<table style="border-collapse:collapse;width:100%;background:#fff">${p.specs.map((s) => `<tr><td style="padding:10px;border-bottom:1px solid #e4e4e7;color:#71717a">${esc(s.label)}</td><td style="padding:10px;border-bottom:1px solid #e4e4e7"><input value="${esc(s.value)}" style="width:100%;border:1px solid #d4d4d8;padding:6px"></td></tr>`).join('')}</table>
<p style="color:#71717a">The product team edits specs here. dotCMS only stores the SKU. Last synced from ERP: ${esc(p.lastSyncedFromErp)}</p>`
    : `<h1>SKU ${esc(parts[1])} not found</h1>`}
</main></body>`);
      return true;
    }
    return false;
  };

  return { find, handle };
}
