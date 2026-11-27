// Builds the Amplify Hosting bundle (.amplify-hosting/) from the Angular SSR output.
// Adapted from Nicolas Molina's spike. Spec: https://docs.aws.amazon.com/amplify/latest/userguide/ssr-deployment-specification.html
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist', 'angular-ssr');
const out = join(root, '.amplify-hosting');
const compute = join(out, 'compute', 'default');

if (!existsSync(join(dist, 'server', 'server.mjs'))) {
  console.error('dist/angular-ssr/server/server.mjs not found. Run `ng build` first.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(compute, { recursive: true });

// Static assets. In outputMode "server" Angular emits index.csr.html, never served as a plain file.
cpSync(join(dist, 'browser'), join(out, 'static'), { recursive: true });
// Compute: the SSR server bundle (the PIM mock and its data are bundled in) + the :3000 entry.
cpSync(join(dist, 'server'), join(compute, 'server'), { recursive: true });
cpSync(join(root, 'amplify', 'compute-entry.cjs'), join(compute, 'compute-entry.cjs'));
// Runtime env written by amplify.yml from the console variables.
if (existsSync(join(root, '.env'))) cpSync(join(root, '.env'), join(compute, '.env'));
cpSync(join(root, 'amplify', 'deploy-manifest.json'), join(out, 'deploy-manifest.json'));

const size = (dir) =>
  readdirSync(dir, { withFileTypes: true }).reduce(
    (sum, e) => sum + (e.isDirectory() ? size(join(dir, e.name)) : statSync(join(dir, e.name)).size),
    0,
  );
console.log(`.amplify-hosting ready. compute: ${(size(compute) / 1048576).toFixed(1)} MB (limit 220 MB)`);
