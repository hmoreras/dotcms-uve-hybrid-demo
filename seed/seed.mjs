#!/usr/bin/env node
/**
 * Seeds a dotCMS instance with the "Northpoint" UVE headless hybrid demo.
 * Idempotent: run it again and it only creates what is missing.
 *
 * Needs (env or seed/seed.env):
 *   DOTCMS_URL            dotCMS base URL (lab: http://localhost:8080)
 *   DOTCMS_ADMIN_TOKEN    admin API token, or DOTCMS_ADMIN_USER + DOTCMS_ADMIN_PASSWORD
 *   SITE_NAME             site to create (default northpoint.local)
 *   PREVIEW_URL           where the editor loads the app (default http://localhost:4102)
 *   PUBLIC_URL            public app, used by the PIM preview custom field (default http://localhost:4100)
 *
 * Writes ../.env with the read-only token the app uses (the admin token never goes there).
 * Flags: --rotate-token  issue a new reader token even if .env already has one.
 */
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { deflateSync, crc32 } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
// SEED_ENV picks another config, e.g. SEED_ENV=seed/seed.cloud.env for a Cloud Control env.
loadEnvFile(process.env.SEED_ENV ? join(appDir, process.env.SEED_ENV) : join(here, 'seed.env'));

const DOTCMS = (process.env.DOTCMS_URL || 'http://localhost:8080').replace(/\/$/, '');
const SITE_NAME = process.env.SITE_NAME || 'northpoint.local';
const PREVIEW_URL = process.env.PREVIEW_URL || 'http://localhost:4102';
const PUBLIC_URL = process.env.PUBLIC_URL || 'http://localhost:4100';
const READER_EMAIL = process.env.READER_EMAIL || `frontend-reader@${SITE_NAME}`;
const PIM_PREVIEW_VTL = '/application/vtl/custom-fields/pim-preview.vtl';
const WIDGETS_DIR = '/application/vtl/custom-widgets';
const WIDGET_VTL = ['text-image-section', 'rich-text', 'promo-card', 'custom-html'];
const SYSTEM_WORKFLOW = 'd61a59e1-a49c-46f2-a929-db2b4bfa88b2';
const ROTATE = process.argv.includes('--rotate-token');

let TOKEN = process.env.DOTCMS_ADMIN_TOKEN;

// ---------------------------------------------------------------- helpers

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

async function api(method, path, body, { ok = [200], raw = false } = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${DOTCMS}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!ok.includes(res.status)) {
    throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  }
  return raw ? { status: res.status, json } : json;
}

function safeJson(t) {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

const step = (msg) => console.log(`\n▸ ${msg}`);
const done = (msg) => console.log(`  ✓ ${msg}`);
const skip = (msg) => console.log(`  · ${msg}`);

/** Fires a System Workflow default action (PUBLISH, EDIT = save a draft, NEW). */
async function fire(action, contentlet, file) {
  const path = `/api/v1/workflow/actions/default/fire/${action}`;
  if (!file) return (await api('PUT', path, { contentlet })).entity;
  const form = new FormData();
  form.append('json', JSON.stringify({ contentlet }));
  form.append('file', new Blob([file.data], { type: file.type ?? 'image/png' }), file.name);
  return (await api('PUT', path, form)).entity;
}

// ---------------------------------------------------------------- sample images

/** Tiny PNG encoder: a two-color diagonal gradient with soft circles. No dependencies. */
function makePng(w, h, [c1, c2], circles = []) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w) * 0.6 + (y / h) * 0.4;
      let px = [0, 1, 2].map((i) => c1[i] + (c2[i] - c1[i]) * t);
      for (const [cx, cy, r, a] of circles) {
        const d = Math.hypot(x - cx * w, y - cy * h) / (r * Math.min(w, h));
        if (d < 1) px = px.map((v) => v + (255 - v) * a * (1 - d * d));
      }
      px.forEach((v, i) => (raw[row + 1 + x * 3 + i] = Math.max(0, Math.min(255, Math.round(v)))));
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const IMAGES = {
  'northpoint-hero.png': [1600, 640, [[30, 27, 75], [67, 56, 202]], [[0.8, 0.3, 0.5, 0.25], [0.2, 0.9, 0.3, 0.15]]],
  'northpoint-ideas.png': [900, 675, [[14, 116, 144], [56, 189, 248]], [[0.3, 0.4, 0.35, 0.3]]],
  'northpoint-customers.png': [900, 675, [[190, 18, 60], [251, 146, 60]], [[0.7, 0.6, 0.4, 0.25]]],
  'northpoint-history.png': [900, 675, [[21, 128, 61], [163, 230, 53]], [[0.5, 0.5, 0.45, 0.2]]],
  'northpoint-product.png': [1600, 640, [[15, 23, 42], [71, 85, 105]], [[0.75, 0.5, 0.35, 0.3]]],
};

// ---------------------------------------------------------------- content model

const F = (clazz, variable, name, extra = {}) => ({
  clazz: `com.dotcms.contenttype.model.field.Immutable${clazz}Field`,
  variable,
  name,
  indexed: true,
  ...extra,
});

/**
 * VTL widgets write their HTML into $dotJSON so it arrives inside the Page API
 * response (widgetCodeJSON). One request, and the editor shows the draft too.
 */
/** Widget code is only a reference: the VTL lives in a file on the site (seed/vtl/custom-widgets). */
const widgetVtl = (name) => `#dotParse('//${SITE_NAME}${WIDGETS_DIR}/${name}.vtl')`;

const CONTENT_TYPES = [
  {
    variable: 'DemoBanner',
    name: 'Demo Banner',
    icon: 'image',
    clazz: 'Simple',
    fields: [
      F('Text', 'title', 'Title', { required: true, listed: true }),
      F('Text', 'subtitle', 'Subtitle'),
      F('Image', 'image', 'Image'),
    ],
  },
  {
    variable: 'DemoTextImageSection',
    name: 'Demo Text Image Section',
    icon: 'view_quilt',
    clazz: 'Widget',
    fields: [
      F('Text', 'title', 'Title', { listed: true }),
      F('Wysiwyg', 'description', 'Description'),
      F('Image', 'image', 'Image'),
      F('Select', 'imageDirection', 'Image Direction', { values: 'Left\r\nRight' }),
      F('Text', 'ctaLabel', 'CTA Label'),
    ],
    widgetCode: widgetVtl('text-image-section'),
  },
  {
    variable: 'DemoRichText',
    name: 'Demo Rich Text',
    icon: 'notes',
    clazz: 'Widget',
    fields: [F('Wysiwyg', 'content', 'Content')],
    widgetCode: widgetVtl('rich-text'),
  },
  {
    // Never mapped in Angular on purpose: proves the generic fallback.
    variable: 'DemoPromoCard',
    name: 'Demo Promo Card',
    icon: 'campaign',
    clazz: 'Widget',
    fields: [
      F('Text', 'eyebrow', 'Eyebrow'),
      F('Text', 'headline', 'Headline', { listed: true }),
      F('Text', 'text', 'Text'),
      F('Text', 'buttonLabel', 'Button label'),
    ],
    widgetCode: widgetVtl('promo-card'),
  },
  {
    // A marketer pastes HTML (from a designer, or generated with AI). No deploy.
    variable: 'DemoCustomHtml',
    name: 'Demo Custom HTML',
    icon: 'code',
    clazz: 'Widget',
    fields: [F('TextArea', 'html', 'HTML')],
    widgetCode: widgetVtl('custom-html'),
  },
  {
    variable: 'DemoProductPlaceholder',
    name: 'Demo Product Placeholder',
    icon: 'inventory_2',
    clazz: 'Simple',
    fields: [
      F('Text', 'label', 'Label', { required: true, listed: true }),
      F('Text', 'productSku', 'Product SKU (from PIM)', { required: true }),
      F('Custom', 'pimPreview', 'PIM preview (read-only)', { indexed: false, values: pimPreviewField() }),
    ],
  },
];

/**
 * Custom field: only a reference. The logic lives in a VTL file on the site
 * (seed/vtl/pim-preview.vtl -> PIM_PREVIEW_VTL), so other fields and content types can
 * reuse it with their own parameters. `//site/path` makes #dotParse resolve on the demo
 * site even when the form is opened from another site.
 */
function pimPreviewField() {
  return `#set($pimBaseUrl = "${PUBLIC_URL}")
#set($pimSkuField = "productSku")
#dotParse('//${SITE_NAME}${PIM_PREVIEW_VTL}')`;
}

// ---------------------------------------------------------------- pages

/** row -> contentlets. `draft` = published first, then saved again without publishing. */
const PAGES = [
  {
    // The site root (/) resolves to /index; without it the home URL is a 404.
    folder: '/',
    url: 'index',
    title: 'Northpoint',
    rows: [
      [{ type: 'DemoBanner', title: 'Valves, sensors and controls that last for decades', subtitle: 'Northpoint keeps water, energy and buildings running.', image: 'northpoint-hero.png' }],
      [
        {
          type: 'DemoRichText',
          widgetTitle: 'Home intro',
          content: '<h2>Start here</h2><ul><li><a href="/about">About Northpoint</a>: who we are and how we build products with our customers.</li><li><a href="/products/sv-200-smart-valve">SV-200 Smart Valve</a>: product data comes live from our product system (PIM).</li></ul>',
        },
      ],
      [{ type: 'DemoTextImageSection', widgetTitle: 'Featured product', title: 'Meet the SV-200 Smart Valve', description: '<p>Flow, pressure and valve position in real time, so maintenance teams fix issues before they become outages.</p>', image: 'northpoint-product.png', imageDirection: 'Right', ctaLabel: 'See the SV-200' }],
    ],
  },
  {
    folder: '/',
    url: 'about',
    title: 'About Northpoint',
    menu: 1,
    rows: [
      [{ type: 'DemoBanner', title: 'About Northpoint', subtitle: 'Engineering the flow of everyday infrastructure since 1962.', image: 'northpoint-hero.png' }],
      [
        {
          type: 'DemoRichText',
          widgetTitle: 'About intro',
          content: '<p><strong>Northpoint</strong> designs valves, sensors and controls that keep water, energy and buildings running. Our teams work in 14 countries with one goal: products that are simple to install and last for decades.</p>',
          draft: { content: '<p><strong>Northpoint</strong> designs valves, sensors and controls that keep water, energy and buildings running. Our teams work in 14 countries with one goal: products that are simple to install and last for decades.</p><p><em>New this quarter: every product ships with a digital passport. (Draft, not published yet.)</em></p>' },
        },
        { type: 'DemoTextImageSection', widgetTitle: 'Ideas', title: 'We turn ideas into products people rely on', description: '<p>From the first sketch to the factory floor, our engineers work side by side with the customers who will install and maintain each product.</p>', image: 'northpoint-ideas.png', imageDirection: 'Left', ctaLabel: 'Our purpose' },
        {
          type: 'DemoTextImageSection',
          widgetTitle: 'Customers',
          title: 'Built with our customers, not just for them',
          description: '<p>Utilities, builders and facility teams test our prototypes in the field. Their feedback decides what ships.</p>',
          image: 'northpoint-customers.png',
          imageDirection: 'Right',
          ctaLabel: 'How we work',
          draft: { title: 'Built together with our customers (draft title)' },
        },
        { type: 'DemoTextImageSection', widgetTitle: 'History', title: '60 years of engineering', description: '<p>What started as a small valve workshop is now a global team, still obsessed with reliability.</p>', image: 'northpoint-history.png', imageDirection: 'Left', ctaLabel: 'Our history' },
      ],
      [{ type: 'DemoPromoCard', widgetTitle: 'Careers promo', eyebrow: 'Careers', headline: 'Join the team that keeps cities flowing', text: 'Engineering, product and field roles in 14 countries.', buttonLabel: 'See open roles' }],
    ],
  },
  {
    folder: '/products',
    url: 'sv-200-smart-valve',
    title: 'SV-200 Smart Valve',
    menu: 1,
    rows: [
      [{ type: 'DemoBanner', title: 'SV-200 Smart Valve', subtitle: 'Connected flow control for buildings and utilities.', image: 'northpoint-product.png' }],
      [
        { type: 'DemoProductPlaceholder', label: 'SV-200 specs', productSku: 'NP-VALVE-200' },
        {
          type: 'DemoCustomHtml',
          widgetTitle: 'Sustainability at a glance',
          onlyDraft: true,
          html: '<div style="border-radius:12px;padding:24px;background:#ecfdf5;color:#065f46;font-family:system-ui"><h3 style="margin:0 0 8px">Sustainability at a glance</h3><ul style="margin:0;padding-left:18px"><li>98% recyclable by weight</li><li>Digital product passport</li><li>Repairable in the field</li></ul></div>',
        },
      ],
      [{ type: 'DemoRichText', widgetTitle: 'Product copy', content: '<p>The SV-200 reports flow, pressure and valve position in real time, so maintenance teams fix issues before they become outages.</p>' }],
    ],
  },
];

// ---------------------------------------------------------------- steps

async function auth() {
  if (TOKEN) return;
  const user = process.env.DOTCMS_ADMIN_USER;
  const password = process.env.DOTCMS_ADMIN_PASSWORD;
  if (!user || !password) throw new Error('Set DOTCMS_ADMIN_TOKEN or DOTCMS_ADMIN_USER + DOTCMS_ADMIN_PASSWORD');
  const res = await fetch(`${DOTCMS}/api/v1/authentication/api-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, password, expirationDays: 1, label: 'uve-hybrid-demo seed' }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status}`);
  TOKEN = (await res.json()).entity.token;
}

async function ensureSite() {
  step(`Site ${SITE_NAME}`);
  const found = (await api('GET', `/api/v1/site?filter=${encodeURIComponent(SITE_NAME)}&per_page=50`)).entity.find((s) => (s.siteName ?? s.hostname) === SITE_NAME);
  if (found) {
    skip(`exists (${found.identifier})`);
    return found.identifier;
  }
  const site = (await api('POST', '/api/v1/site', { siteName: SITE_NAME })).entity;
  await api('PUT', `/api/v1/site/${site.identifier}/_publish`, null, { ok: [200, 400] });
  done(`created (${site.identifier})`);
  return site.identifier;
}

async function ensureContentTypes(siteId) {
  step('Content types');
  for (const def of CONTENT_TYPES) {
    let { status, json } = await api('GET', `/api/v1/contenttype/id/${def.variable}`, null, { ok: [200, 404], raw: true });
    if (status === 404) {
      json = await api('POST', '/api/v1/contenttype', {
        clazz: `com.dotcms.contenttype.model.type.Immutable${def.clazz}ContentType`,
        name: def.name,
        variable: def.variable,
        icon: def.icon,
        host: siteId,
        workflow: [SYSTEM_WORKFLOW],
        fields: def.fields,
      });
      json = { entity: Array.isArray(json.entity) ? json.entity[0] : json.entity };
      done(`${def.variable} created`);
    } else {
      skip(`${def.variable} exists`);
    }
    // Keep widget code and the PIM field in sync with this script (safe to re-run).
    const type = json.entity;
    const sync = { widgetCode: def.widgetCode, pimPreview: def.fields.find((f) => f.variable === 'pimPreview')?.values };
    for (const [variable, values] of Object.entries(sync)) {
      const field = values && type.fields.find((f) => f.variable === variable);
      if (field && field.values !== values) {
        await api('PUT', `/api/v1/contenttype/${type.id}/fields/id/${field.id}`, { ...field, values });
        done(`${def.variable}.${variable} updated`);
      }
    }
  }
}

async function search(query) {
  return (await api('POST', '/api/content/_search', { query, limit: 1 })).entity.jsonObjectView.contentlets;
}

async function ensureImages(siteId) {
  step('Sample images (generated, no external files)');
  const ids = {};
  for (const [name, [w, h, colors, circles]] of Object.entries(IMAGES)) {
    const hit = await search(`+contentType:dotAsset +conhost:${siteId} +title:"${name}" +deleted:false`);
    if (hit.length) {
      ids[name] = hit[0].identifier;
      skip(`${name} exists`);
      continue;
    }
    const c = await fire('PUBLISH', { contentType: 'dotAsset', hostFolder: siteId, title: name }, { name, data: makePng(w, h, colors, circles) });
    ids[name] = c.identifier;
    done(`${name} uploaded`);
  }
  return ids;
}

async function ensureVtlFiles(siteId) {
  step('VTL files');
  const files = { [PIM_PREVIEW_VTL]: join(here, 'vtl/pim-preview.vtl') };
  for (const name of WIDGET_VTL) files[`${WIDGETS_DIR}/${name}.vtl`] = join(here, `vtl/custom-widgets/${name}.vtl`);
  for (const [path, source] of Object.entries(files)) {
    const folder = path.slice(0, path.lastIndexOf('/'));
    const name = path.slice(path.lastIndexOf('/') + 1);
    const data = readFileSync(source);
    await ensureFolder(folder);
    const hit = await search(`+contentType:FileAsset +conhost:${siteId} +path:"${path}" +deleted:false`);
    if (hit.length) {
      const current = await fetch(`${DOTCMS}/contentAsset/raw-data/${hit[0].identifier}/fileAsset`, {
        headers: { Authorization: `Bearer ${TOKEN}` },
      }).then((r) => r.text());
      if (current === data.toString()) {
        skip(`${path} up to date`);
        continue;
      }
    }
    await fire('PUBLISH', {
      contentType: 'FileAsset',
      hostFolder: `${SITE_NAME}:${folder}`,
      title: name,
      fileName: name,
      ...(hit.length ? { identifier: hit[0].identifier } : {}),
    }, { name, data, type: 'text/plain' });
    done(`${path} ${hit.length ? 'updated' : 'uploaded'}`);
  }
}

/**
 * A real container instead of SYSTEM_CONTAINER: it limits each slot to the Demo* types (the UVE
 * palette only offers those), and publishing the page also publishes its draft contentlets.
 * dotCMS finds those drafts through the container's identifier, which SYSTEM_CONTAINER lacks.
 * The container code only matters for VTL rendering; the Angular app renders from the Page API.
 */
async function ensureContainer(siteId) {
  step('Container');
  const title = 'Northpoint Content';
  const list = (await api('GET', `/api/v1/containers?filter=${encodeURIComponent(title)}&host=${siteId}&per_page=10`)).entity;
  const existing = list.find((c) => c.title === title);
  if (existing) {
    skip(`exists (${existing.identifier})`);
    return existing.identifier;
  }
  const containerStructures = [];
  for (const def of CONTENT_TYPES) {
    const type = (await api('GET', `/api/v1/contenttype/id/${def.variable}`)).entity;
    containerStructures.push({ structureId: type.id, code: '<div>$!{title}</div>' });
  }
  const c = (await api('POST', '/api/v1/containers', {
    title,
    friendlyName: title,
    hostId: siteId,
    maxContentlets: 10,
    notes: 'Northpoint demo: accepts only the Demo* content types',
    containerStructures,
  })).entity;
  await api('PUT', `/api/v1/containers/_publish?containerId=${c.identifier}`);
  done(`created and published (${c.identifier}): ${CONTENT_TYPES.map((d) => d.variable).join(', ')}`);
  return c.identifier;
}

async function ensureTemplate(siteId, containerId) {
  step('Template');
  const title = 'Northpoint Template (demo)';
  const list = (await api('GET', `/api/v1/templates?filter=${encodeURIComponent(title)}&host=${siteId}&per_page=10`)).entity;
  const existing = list.find((t) => t.title === title);
  if (existing) {
    skip(`exists (${existing.identifier})`);
    return existing.identifier;
  }
  // A designed template needs a theme folder. The headless app never renders it,
  // so an empty folder on the demo site is enough.
  const themePath = '/application/themes/northpoint';
  await ensureFolder(themePath);
  const theme = (await api('GET', `/api/v1/folder/siteId/${siteId}/path${themePath}/`)).entity;
  const row = (uuid) => ({ columns: [{ containers: [{ identifier: containerId, uuid: String(uuid) }], leftOffset: 1, width: 12 }] });
  // POST + _publish, not _savepublish: _savepublish ignores siteId and saves the template on the
  // request's current site (the default site), so the lookup above never found it again.
  const t = (await api('POST', '/api/v1/templates', {
    title,
    siteId,
    drawed: true,
    body: '<!-- designed template: layout below -->',
    theme: theme.identifier ?? theme.inode,
    layout: { body: { rows: [row(1), row(2), row(3)] }, header: false, footer: false, sidebar: null },
  })).entity;
  await api('PUT', '/api/v1/templates/_publish', [t.identifier]);
  done(`created and published (${t.identifier}): 3 rows with the "Northpoint Content" container`);
  return t.identifier;
}

async function ensureFolder(folder) {
  if (folder === '/') return;
  await api('POST', `/api/v1/folder/createfolders/${encodeURIComponent(SITE_NAME)}`, [folder], { ok: [200, 400] });
}

async function ensurePages(siteId, containerId, templateId, images) {
  for (const page of PAGES) {
    const path = `${page.folder === '/' ? '' : page.folder}/${page.url}`;
    step(`Page ${path}`);
    const existing = await api('GET', `/api/v1/page/json${path}?host_id=${siteId}&mode=WORKING`, null, { ok: [200, 404], raw: true });
    if (existing.status === 200 && existing.json.entity.template?.identifier !== templateId) {
      skip(`⚠ exists on another template (${existing.json.entity.template?.title}); delete the page to re-create it on "Northpoint Template (demo)"`);
      continue;
    }
    const hasContent = existing.status === 200 &&
      Object.values(existing.json.entity.containers ?? {}).some((c) => Object.values(c.contentlets ?? {}).some((l) => l.length));
    if (hasContent) {
      skip('exists with content (delete the page to re-create it)');
      continue;
    }
    await ensureFolder(page.folder);
    const pageId = existing.status === 200
      ? existing.json.entity.page.identifier
      : (await fire('PUBLISH', {
          contentType: 'htmlpageasset',
          title: page.title,
          url: page.url,
          friendlyName: page.title,
          hostFolder: page.folder === '/' ? siteId : `${SITE_NAME}:${page.folder}`,
          template: templateId,
          cachettl: '0',
          showOnMenu: !!page.menu,
          sortOrder: page.menu ?? 0,
        })).identifier;
    done(`page ${pageId}`);

    const containers = [];
    for (const [i, row] of page.rows.entries()) {
      const ids = [];
      for (const item of row) {
        const { type, draft, onlyDraft, image, ...fields } = item;
        const contentlet = { contentType: type, languageId: 1, hostFolder: siteId, ...fields, ...(image ? { image: images[image] } : {}) };
        const c = await fire(onlyDraft ? 'NEW' : 'PUBLISH', contentlet);
        ids.push(c.identifier);
        done(`${type} ${onlyDraft ? 'saved as draft only (never published)' : 'published'} ${c.identifier}`);
        if (draft) {
          await fire('EDIT', { ...contentlet, ...draft, identifier: c.identifier });
          done(`  draft saved on top of the live version: ${Object.keys(draft).join(', ')}`);
        }
      }
      containers.push({ identifier: containerId, uuid: String(i + 1), contentletsId: ids });
    }
    await api('POST', `/api/v1/page/${pageId}/content`, containers);
    done('contentlets placed on the page');
  }
}

async function ensureReader(siteId) {
  step(`Read-only API user ${READER_EMAIL}`);
  const found = (await api('GET', `/api/v1/users/filter?filter=${encodeURIComponent(READER_EMAIL)}&per_page=20`)).entity
    .find((u) => u.emailAddress === READER_EMAIL);
  let userId = found?.id;
  if (!userId) {
    const u = (await api('POST', '/api/v1/users', {
      firstName: 'Frontend',
      lastName: 'Reader',
      email: READER_EMAIL,
      password: randomPassword(),
      active: true,
    })).entity;
    userId = u.userID ?? u.userId ?? u.id;
    done(`created ${userId}`);
  } else {
    skip(`exists ${userId}`);
  }
  const READ = ['READ'];
  await api('PUT', `/api/v1/permissions/user/${userId}/asset/${siteId}`, {
    permissions: { INDIVIDUAL: READ, HOST: READ, FOLDER: READ, CONTENT: READ, PAGE: READ, CONTAINER: READ, TEMPLATE: READ, TEMPLATE_LAYOUT: READ },
    cascade: true,
  });
  done('READ only on the site (no write, no publish)');

  const envPath = join(appDir, '.env');
  const current = existsSync(envPath) ? readFileSync(envPath, 'utf-8') : '';
  const sameTarget = current.includes(`DOTCMS_URL=${DOTCMS}\n`) && current.includes(`DOTCMS_SITE_ID=${siteId}\n`);
  if (sameTarget && /DOTCMS_AUTH_TOKEN=\S+/.test(current) && !ROTATE) {
    skip('.env already has a reader token (use --rotate-token for a new one)');
    return;
  }
  const token = (await api('POST', '/api/v1/apitoken', {
    userId,
    expirationSeconds: 60 * 60 * 24 * 90,
    network: '0.0.0.0/0',
  })).entity.jwt;
  writeFileSync(envPath, `# Written by seed/seed.mjs. Read-only token: never commit, never send to the browser.\nDOTCMS_URL=${DOTCMS}\nDOTCMS_AUTH_TOKEN=${token}\nDOTCMS_SITE_ID=${siteId}\n`);
  chmodSync(envPath, 0o600);
  done('reader token (90 days) written to .env (chmod 600)');
}

async function ensureUve(siteId) {
  step('UVE app (dotema-config-v2)');
  const value = JSON.stringify({ config: [{ pattern: '(.*)', url: PREVIEW_URL }] });
  await api('POST', `/api/v1/apps/dotema-config-v2/${siteId}`, { configuration: { value, hidden: false } });
  done(`${SITE_NAME} -> ${PREVIEW_URL} (the preview instance; the public one is never framed)`);
}

// ---------------------------------------------------------------- menu

const pagePath = (page) => `${page.folder === '/' ? '' : page.folder}/${page.url}`;
const MENU_FOLDERS = [{ path: '/products', title: 'Products', order: 2 }];

/**
 * The app's top menu comes from the dotCMS Navigation API, which lists only published pages and
 * folders marked "Show on Menu". Publishing a page also publishes the drafts on it (real
 * container), so restoreDemoDrafts() puts the demo's drafts back right after.
 */
async function ensureMenu(siteId) {
  step('Top menu (Navigation API: "Show on Menu")');
  for (const f of MENU_FOLDERS) {
    await api('PUT', '/api/v1/assets/folders', {
      assetPath: `//${SITE_NAME}${f.path}/`,
      data: { title: f.title, showOnMenu: true, sortOrder: f.order },
    });
    done(`folder ${f.path} on the menu (order ${f.order})`);
  }
  let published = false;
  for (const page of PAGES.filter((p) => p.menu)) {
    const live = (await api('GET', `/api/v1/page/json${pagePath(page)}?host_id=${siteId}&mode=LIVE`)).entity.page;
    if (live.showOnMenu === true || live.showOnMenu === 'true') {
      skip(`${pagePath(page)} already on the menu`);
      continue;
    }
    await fire('PUBLISH', { identifier: live.identifier, showOnMenu: true, sortOrder: page.menu });
    published = true;
    done(`${pagePath(page)} on the menu (order ${page.menu})`);
  }
  return published;
}

/**
 * Puts the demo's draft vs. live state back when something (a page publish) published the drafts.
 * Live must hold the original text and working the draft, so: publish the original fields if live
 * has something else, then save the draft on top. Safe to re-run.
 */
async function restoreDemoDrafts(siteId, containerId) {
  step('Demo drafts (draft vs. live)');
  for (const page of PAGES) {
    const pageJson = (await api('GET', `/api/v1/page/json${pagePath(page)}?host_id=${siteId}&mode=WORKING`)).entity;
    const slots = pageJson.containers?.[containerId]?.contentlets ?? {};
    // Live versions straight from the Page API (not the search index, which can lag right after a publish).
    const livePage = (await api('GET', `/api/v1/page/json${pagePath(page)}?host_id=${siteId}&mode=LIVE`)).entity;
    const liveById = new Map(Object.values(livePage.containers?.[containerId]?.contentlets ?? {}).flat().map((x) => [x.identifier, x]));
    const live = (identifier) => liveById.get(identifier);
    for (const [i, row] of page.rows.entries()) {
      const placed = slots[`uuid-${i + 1}`] ?? [];
      for (const [j, item] of row.entries()) {
        if (!item.draft && !item.onlyDraft) continue;
        const c = placed[j];
        const where = `${item.type} on ${pagePath(page)}`;
        if (!c || c.contentType !== item.type) {
          skip(`${pagePath(page)} row ${i + 1}: ${item.type} not where the seed put it, left alone`);
          continue;
        }
        const liveVersion = live(c.identifier);
        if (item.onlyDraft) {
          if (liveVersion) {
            await fire('UNPUBLISH', { identifier: c.identifier });
            done(`${where} back to draft only`);
          } else skip(`${where} still draft only`);
          continue;
        }
        const keys = Object.keys(item.draft);
        const original = Object.fromEntries(keys.map((k) => [k, item[k]]));
        if (keys.some((k) => liveVersion?.[k] !== original[k])) {
          await fire('PUBLISH', { identifier: c.identifier, ...original });
          await fire('EDIT', { identifier: c.identifier, ...item.draft });
          done(`${where}: original republished, draft saved on top (${keys.join(', ')})`);
        } else if (keys.some((k) => c[k] !== item.draft[k])) {
          await fire('EDIT', { identifier: c.identifier, ...item.draft });
          done(`${where}: draft saved on top (${keys.join(', ')})`);
        } else skip(`${where} still a draft`);
      }
    }
  }
}

// ---------------------------------------------------------------- editorial team

/**
 * Two back-office users so the demo isn't run as an admin:
 *  - marketer: edits in UVE, and can publish directly or send to review.
 *  - reviewer: gets "Send for review" tasks and approves (publishes) or rejects them.
 * Both only see this site, through roles with the editor menus. Passwords are random and never
 * printed: set them in dotAdmin (Settings > Users) before the demo.
 */
const TEAM = [
  { key: 'marketer', email: `marketer@${SITE_NAME}`, firstName: 'Maria', lastName: 'Marketer', role: 'Northpoint Marketer' },
  { key: 'reviewer', email: `reviewer@${SITE_NAME}`, firstName: 'Rafa', lastName: 'Reviewer', role: 'Northpoint Reviewer' },
];
const TEAM_LAYOUTS = ['Site', 'Content', 'Digital Assets', 'Dashboard'];
const WORKFLOW_NAME = 'Northpoint Approval';
const uuid = () => crypto.randomUUID();
// Random and never shown. Meets the strictest dotCMS policy (15-64 chars, upper, lower, digit, symbol).
const randomPassword = () => `${randomBytes(24).toString('base64url')}aZ7!`;

// Roles created here have no parent, so they are in the root list (/_search misses them).
async function findRole(name) {
  return ((await api('GET', '/api/v1/roles')).entity ?? []).find((r) => r.name === name);
}

async function ensureRoles(siteId) {
  step('Editorial roles');
  const layouts = (await api('GET', '/api/v1/roles/layouts')).entity;
  const layoutIds = TEAM_LAYOUTS.map((n) => layouts.find((l) => l.name === n)?.id).filter(Boolean);
  const roles = {};
  for (const member of TEAM) {
    // canEdit* = whether layouts, users and permissions may be assigned to this role (all needed here).
    const form = {
      roleName: member.role,
      roleKey: member.role.toLowerCase().replace(/\s+/g, '-'),
      description: `Northpoint demo: ${member.key} on ${SITE_NAME}`,
      canEditUsers: true,
      canEditPermissions: true,
      canEditLayouts: true,
    };
    let role = await findRole(member.role);
    if (role) {
      role = (await api('PUT', `/api/v1/roles/${role.id}`, form)).entity ?? role;
      skip(`${member.role} exists`);
    } else {
      role = (await api('POST', '/api/v1/roles', form)).entity;
      done(`${member.role} created`);
    }
    roles[member.key] = role.id ?? role.roleId;
    await api('POST', '/api/v1/roles/layouts', { roleId: roles[member.key], layoutIds });
    // Read, edit and publish what lives on this site; read-only on the structure it renders with.
    const RWP = ['READ', 'WRITE', 'PUBLISH'];
    await api('PUT', `/api/v1/permissions/role/${roles[member.key]}/asset/${siteId}?cascade=true`, {
      permissions: {
        INDIVIDUAL: ['READ'], HOST: ['READ'], FOLDER: ['READ', 'WRITE', 'CAN_ADD_CHILDREN'],
        CONTENT: RWP, PAGE: RWP, CONTAINER: ['READ'], TEMPLATE: ['READ'], TEMPLATE_LAYOUT: ['READ'],
        // WRITE on a content type = create and edit its content (changing the type itself needs the Content Model menu).
        CONTENT_TYPE: RWP,
      },
    });
    done(`${member.role}: menus ${TEAM_LAYOUTS.join(', ')}; read/edit/publish on ${SITE_NAME}`);
  }
  return roles;
}

/**
 * "Northpoint Approval" is the System Workflow plus a review step: Send for review (marketer,
 * assigned to the reviewer role), then Approve and publish or Reject (reviewer). Publish stays
 * available to anyone who can publish, so the marketer can still publish directly. Built from the
 * target's own System Workflow export, so the special "anyone who can edit/publish" roles match.
 */
async function ensureWorkflow(roles) {
  step(`Workflow "${WORKFLOW_NAME}"`);
  const schemes = (await api('GET', '/api/v1/workflow/schemes')).entity;
  const existing = schemes.find((s) => s.name === WORKFLOW_NAME && !s.archived);
  if (existing) {
    skip(`exists (${existing.id})`);
    return existing.id;
  }
  const exp = (await api('GET', `/api/v1/workflow/schemes/${SYSTEM_WORKFLOW}/export`)).entity;
  const w = exp.workflowObject;
  const ids = new Map();
  const id = (old) => (old && /^[0-9a-f-]{36}$/.test(old) ? (ids.get(old) ?? ids.set(old, uuid()).get(old)) : old);

  const schemeId = id(SYSTEM_WORKFLOW);
  const now = Date.now();
  const scheme = { ...w.schemes[0], id: schemeId, name: WORKFLOW_NAME, variableName: 'NorthpointApproval', system: false, creationDate: now, modDate: now,
    description: 'Northpoint demo: save, publish directly, or send for review' };
  const steps = w.steps.map((s) => ({ ...s, id: id(s.id), schemeId, myOrder: s.name === 'Published' ? 3 : s.name === 'Archived' ? 4 : s.myOrder }));
  const stepId = (name) => steps.find((s) => s.name === name).id;
  const review = { ...steps[0], id: uuid(), name: 'In Review', myOrder: 2 };
  steps.push(review);
  const actions = w.actions.map((a) => ({ ...a, id: id(a.id), schemeId, nextStep: id(a.nextStep) }));
  const actionClasses = w.actionClasses.map((c) => ({ ...c, id: id(c.id), actionId: id(c.actionId) }));
  const actionClassParams = w.actionClassParams.map((p) => ({ ...p, id: id(p.id), actionClassId: id(p.actionClassId) }));
  const actionSteps = w.actionSteps.map((s) => ({ ...s, actionId: id(s.actionId), stepId: id(s.stepId) }));
  const permissions = exp.permissions.map((p) => ({ ...p, inode: id(p.inode) }));

  const base = actions.find((a) => a.name === 'Save');
  const editable = ['LOCKED', 'UNLOCKED', 'NEW', 'UNPUBLISHED', 'PUBLISHED', 'EDITING'];
  const addAction = (name, { nextStep, showOn, classes, role, assign, commentable, inSteps }) => {
    const action = { ...base, id: uuid(), name, nextStep, showOn, commentable: !!commentable, assignable: !!assign,
      nextAssign: assign ?? base.nextAssign, order: 0 };
    actions.push(action);
    classes.forEach((clazz, order) => {
      const template = w.actionClasses.find((c) => c.clazz.endsWith(`.${clazz}`));
      actionClasses.push({ ...template, id: uuid(), actionId: action.id, order });
    });
    permissions.push({ ...exp.permissions[0], inode: action.id, roleId: role, permission: 1 });
    inSteps.forEach((s, i) => actionSteps.push({ actionId: action.id, stepId: s, actionOrder: String(10 + i) }));
    return action;
  };
  addAction('Send for review', { nextStep: review.id, showOn: editable, classes: ['SaveContentAsDraftActionlet', 'CheckinContentActionlet'],
    role: roles.marketer, assign: roles.reviewer, commentable: true, inSteps: [stepId('New'), stepId('Draft'), stepId('Published')] });
  addAction('Approve and publish', { nextStep: stepId('Published'), showOn: [...editable, 'LISTING'],
    classes: ['SaveContentActionlet', 'PublishContentActionlet', 'CheckinContentActionlet'], role: roles.reviewer, inSteps: [review.id] });
  addAction('Reject', { nextStep: stepId('Draft'), showOn: [...editable, 'LISTING'], classes: ['CheckinContentActionlet'],
    role: roles.reviewer, assign: roles.marketer, commentable: true, inSteps: [review.id] });
  // The reviewer can also fix small things while reviewing.
  actionSteps.push({ actionId: actions.find((a) => a.name === 'Save').id, stepId: review.id, actionOrder: '20' });

  await api('POST', '/api/v1/workflow/schemes/import', {
    workflowObject: { ...w, schemes: [scheme], steps, actions, actionClasses, actionClassParams, actionSteps, schemeSystemActionWorkflowActionMappings: [] },
    permissions,
  });
  // Default actions, so the REST "fire" calls (this seed, headless apps) keep working on these types.
  const map = { NEW: 'Save', EDIT: 'Save', PUBLISH: 'Publish', UNPUBLISH: 'Unpublish', ARCHIVE: 'Archive', UNARCHIVE: 'Unarchive', DELETE: 'Delete', DESTROY: 'Destroy' };
  for (const [systemAction, name] of Object.entries(map)) {
    const action = actions.find((a) => a.name === name);
    if (action) await api('PUT', '/api/v1/workflow/system/actions', { systemAction, actionId: action.id, schemeId });
  }
  done(`imported (${schemeId}): New, Draft, In Review, Published, Archived`);
  return schemeId;
}

async function useWorkflowOnDemoTypes(schemeId) {
  step(`Demo* content types use "${WORKFLOW_NAME}"`);
  for (const def of CONTENT_TYPES) {
    const type = (await api('GET', `/api/v1/contenttype/id/${def.variable}`)).entity;
    const current = (type.workflows ?? []).map((wf) => wf.id);
    if (current.length === 1 && current[0] === schemeId) {
      skip(`${def.variable} already on it`);
      continue;
    }
    await api('PUT', `/api/v1/contenttype/id/${type.id}`, { ...type, workflow: [schemeId] });
    done(`${def.variable}`);
  }
}

async function ensureTeamUsers(roles) {
  step('Editorial users');
  // The "Back-end User" role (dotAdmin login) is not a root role: take it from the admin running this seed.
  const me = await api('GET', '/api/v1/users/current');
  const backend = (await api('GET', `/api/v1/roles/users/${me.userId}`)).entity.find((r) => r.roleKey === 'DOTCMS_BACK_END_USER');
  if (!backend) throw new Error('Back-end User role not found on the admin running the seed');
  for (const member of TEAM) {
    const found = (await api('GET', `/api/v1/users/filter?filter=${encodeURIComponent(member.email)}&per_page=20`)).entity
      .find((u) => u.emailAddress === member.email);
    let userId = found?.id;
    if (userId) {
      skip(`${member.email} exists`);
    } else {
      const u = (await api('POST', '/api/v1/users', {
        firstName: member.firstName,
        lastName: member.lastName,
        email: member.email,
        password: randomPassword(),
        active: true,
      })).entity;
      userId = u.userID ?? u.userId ?? u.id;
      done(`${member.email} created (set its password in dotAdmin > Settings > Users)`);
    }
    for (const roleId of [backend.id, roles[member.key]]) {
      await api('POST', `/api/v1/roles/${roleId}/users/${userId}`, null, { ok: [200, 400, 409] });
    }
    done(`${member.email}: back-end user + ${member.role}`);
  }
}

// ---------------------------------------------------------------- main

console.log(`Seeding ${DOTCMS} (site ${SITE_NAME})`);
await auth();
const siteId = await ensureSite();
await ensureVtlFiles(siteId);
await ensureContentTypes(siteId);
const images = await ensureImages(siteId);
const containerId = await ensureContainer(siteId);
const templateId = await ensureTemplate(siteId, containerId);
await ensurePages(siteId, containerId, templateId, images);
await ensureMenu(siteId);
await restoreDemoDrafts(siteId, containerId);
await ensureReader(siteId);
const roles = await ensureRoles(siteId);
const workflowId = await ensureWorkflow(roles);
await useWorkflowOnDemoTypes(workflowId);
await ensureTeamUsers(roles);
await ensureUve(siteId);
console.log(`\nDone. Editor: ${DOTCMS}/dotAdmin/#/edit-page/content?url=%2Fabout&language_id=1&mode=EDIT_MODE&host_id=${siteId}`);
