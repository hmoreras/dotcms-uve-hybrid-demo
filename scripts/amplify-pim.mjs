// Builds the Amplify Hosting bundle for the standalone mock PIM (APP_ROLE=pim): no Angular, only
// pim/server.mjs, pim/pim.mjs and pim/products.json behind a :3000 entry. Same repo, its own host.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, '.amplify-hosting');
const compute = join(out, 'compute', 'default');

rmSync(out, { recursive: true, force: true });
mkdirSync(compute, { recursive: true });
mkdirSync(join(out, 'static'), { recursive: true });
writeFileSync(join(out, 'static', 'robots.txt'), 'User-agent: *\nDisallow: /\n');

for (const f of ['server.mjs', 'pim.mjs', 'products.json']) cpSync(join(root, 'pim', f), join(compute, f));
writeFileSync(join(compute, 'package.json'), '{ "type": "module" }\n');
cpSync(join(root, 'amplify', 'pim-compute-entry.mjs'), join(compute, 'pim-compute-entry.mjs'));
if (existsSync(join(root, '.env'))) cpSync(join(root, '.env'), join(compute, '.env'));
cpSync(join(root, 'amplify', 'pim-deploy-manifest.json'), join(out, 'deploy-manifest.json'));
console.log('.amplify-hosting ready for the mock PIM (APP_ROLE=pim)');
