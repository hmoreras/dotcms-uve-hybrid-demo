# UVE headless híbrido: demo genérica (Northpoint)

Demo reutilizable para clientes que ya tienen un frontend propio (Angular SSR) y todavía mezclan VTL. Muestra cómo encender UVE headless **sin reescribir nada el día 1** y sin abrir huecos de seguridad. No tiene ningún dato de cliente: "Northpoint" es una empresa ficticia, las imágenes se generan en el seed y el PIM es un mock.

- dotCMS **26.11.18-01** y SDK `@dotcms/*` **26.11.18-1**, fijado a la versión del servidor. Si cambia la versión de dotCMS, fijar el SDK a la nueva y correr `npm install`.
- Angular 22 SSR (Express). Es una copia recortada de `examples/angular-ssr` de dotCMS/core.

## Levantar en el lab (local)
```bash
# dotCMS tiene que estar arriba en :8080 (o cambiar DOTCMS_URL en seed/seed.env)
cp seed/seed.env.example seed/seed.env       # solo la primera vez
./demo.sh seed                               # crea o completa el contenido (idempotente)
./demo.sh start                              # PIM API :4300 + build + :4100 (public) + :4102 (preview)
./demo.sh status | ./demo.sh stop
```
- Editor: http://localhost:8080/dotAdmin/#/edit-page/content?url=%2Fabout&language_id=1&mode=EDIT_MODE&host_id=f18bd2f939d6886ff943966869a08d22
- ⚠️ Cambiar el selector de site a **`northpoint.local`** y cargar el editor **dos veces**. La primera carga después de cambiar de site puede mostrar el iframe de otro site.
- Sitio público: http://localhost:4100/about · Día 1, todo en VTL: http://localhost:4100/about?stage=day1 · Producto: http://localhost:4100/products/sv-200-smart-valve
- API del PIM (JSON): `curl -H 'x-api-key: demo-pim-key' http://localhost:4300/api/products/NP-VALVE-200`. Sin la key responde 401. Pantalla del PIM: http://localhost:4300/products/NP-VALVE-200
- Puertos por defecto: :4100 (public), :4102 (preview), :4300 (PIM). Se cambian con `PUBLIC_PORT`, `PREVIEW_PORT` y `PIM_PORT`.

## Qué crea el seed (`seed/seed.mjs`)
Por REST API, con un token de admin que **solo usa el seed**:

| Pieza | Detalle |
|---|---|
| Site | `northpoint.local` (`SITE_NAME`) |
| Content types | `DemoBanner` (nativo), `DemoTextImageSection` (widget VTL **y** componente Angular), `DemoRichText` (solo VTL), `DemoPromoCard` (solo VTL, **nunca** mapeado en Angular), `DemoCustomHtml` (el marketer pega HTML), `DemoProductPlaceholder` (SKU + custom field "PIM preview"). Todos con System Workflow |
| Widgets VTL | El `widgetCode` de cada widget es solo `#dotParse('//northpoint.local/application/vtl/custom-widgets/<nombre>.vtl')`, un patrón común en sitios VTL que guardan su código en archivos del site. Los archivos (`text-image-section`, `rich-text`, `promo-card`, `custom-html`) salen de `seed/vtl/custom-widgets/` y escriben su HTML en `$dotJSON.put("html", …)`, así llega en el Page API como `widgetCodeJSON.html` |
| Custom field "PIM preview" | La lógica vive en un archivo del site, `/application/vtl/custom-fields/pim-preview.vtl` (fuente: `seed/vtl/pim-preview.vtl`). El campo solo tiene `#set($pimBaseUrl …)`, `#set($pimSkuField …)` y `#dotParse('//northpoint.local/…')`, así otro campo o content type lo reutiliza con sus parámetros. Usa `DotCustomFieldApi` (editor nuevo) y pide el alto del iframe cuando llegan los datos |
| Imágenes | 5 PNG generados por el script (degradados), subidos como dotAsset. No hay archivos externos |
| Container | "Northpoint Content", en el site, acepta solo los 6 tipos `Demo*`. **No se usa `SYSTEM_CONTAINER`**: con él, publicar la página no publica los contenidos en borrador (dotCMS los busca por el identifier del container y `SYSTEM_CONTAINER` no tiene) y la paleta del UVE ofrece todos los tipos de la instancia. El código del container solo sirve para VTL; el app Angular renderiza desde el Page API |
| Template | "Northpoint Template (demo)" en `northpoint.local`: 3 filas con "Northpoint Content" y un tema vacío `/application/themes/northpoint` (obligatorio para templates de diseñador). Se crea con `POST /api/v1/templates` + `_publish`: `_savepublish` ignora `siteId` y lo guarda en el site por defecto |
| Páginas | `/` (`/index`), `/about` y `/products/sv-200-smart-valve` |
| Menú | Sale de la **Navigation API** de dotCMS (`/data/nav` en el servidor, con `host_id`): páginas y carpetas con **Show on Menu**, en su **Sort Order**. El seed marca About (1) y la carpeta Products (2) con el SV-200. Publicar una página publica sus borradores, así que el seed los restaura después (`restoreDemoDrafts`: republica el original y guarda el borrador encima) |
| Borradores | En `/about`, el intro (`DemoRichText`) y el título de la 2a sección: publicados y guardados otra vez **sin publicar**. En el producto, `DemoCustomHtml` existe **solo** como borrador |
| Usuario lector | `frontend-reader@northpoint.local`, con **READ** sobre el site. Token de 90 días en `.env` (chmod 600). Para uno nuevo: `./demo.sh seed --rotate-token` |
| Equipo editorial | Roles **Northpoint Marketer** y **Northpoint Reviewer**: menús Site, Content, Digital Assets y Dashboard; leer, editar y publicar en `northpoint.local` (incluye WRITE en los content types, que es lo que deja crear contenido de ese tipo). Usuarios `marketer@northpoint.local` y `reviewer@northpoint.local` con contraseña aleatoria que nadie conoce: **ponerla en dotAdmin > Settings > Users antes del demo** |
| Workflow | **Northpoint Approval** (copia del System Workflow + paso *In Review*) en los 6 tipos `Demo*`. El marketer puede **Publish** directo o **Send for review** (se asigna al rol revisor); el revisor ve la tarea en Dashboard > Workflow y hace **Approve and publish** o **Reject**. Las acciones por defecto (NEW, EDIT, PUBLISH…) están mapeadas, así el seed y los `fire` por REST siguen funcionando. Las páginas siguen con System Workflow |
| UVE | `dotema-config-v2` de `northpoint.local` apunta a `PREVIEW_URL` (:4102) |

El seed es idempotente: lo que ya existe se salta, y los archivos VTL, el `widgetCode` y el custom field se resincronizan con el script. Para cambiar un widget: editar su `.vtl` en `seed/vtl/` y correr `./demo.sh seed`. Para recrear una página, borrarla en dotCMS y volver a correr el seed.

## Llevarlo a otro dotCMS (por ejemplo un env de cloud.dotcms.dev)
El app no tiene nada fijo apuntando a localhost:8080. Los assets (`/dA`, `/contentAsset`) salen por el mismo origen del app, que los proxea a `DOTCMS_URL`.
Probado el 2026-11-27 en un env de Cloud Control con **Clean (Empty Starter)** e imagen `latest` (26.11.24-01). El seed no necesita nada del demo starter. Cloud Control no deja fijar la versión exacta; si no hay SDK `@dotcms/*` de esa versión, usar el más reciente.
1. En el env: crear un API token de admin y ponerlo en un archivo aparte, `seed/seed.cloud.env` (gitignored), con `DOTCMS_URL=https://<env>` y `DOTCMS_ADMIN_TOKEN=…`. Así `seed/seed.env` sigue apuntando al lab.
2. Respaldar el `.env` del lab (`cp .env .env.lab.local`) y correr `SEED_ENV=seed/seed.cloud.env ./demo.sh seed`: crea todo y reescribe `.env` con el token de solo lectura de ese env. Para volver al lab: `cp .env.lab.local .env && ./demo.sh start`.
3. `./demo.sh start`. Funciona **con el app corriendo en tu máquina**: el iframe de UVE lo carga tu navegador, así que dotCMS en la nube puede enmarcar `http://localhost:4102`. `frame-ancestors` toma el origen de `DOTCMS_URL` (se puede forzar con `DOTCMS_ADMIN_ORIGIN`).
4. El PIM mock también tiene que quedar accesible: el app lo llama con `PIM_URL`, y "Open in PIM" redirige a esa misma URL, así que debe abrirse desde el navegador.
5. Para que el cliente lo abra sin tu máquina, hay que desplegar el app (Vercel, Render, etc.), cambiar `PREVIEW_URL`/`PUBLIC_URL` en `seed.env`, volver a correr el seed (actualiza la config de UVE y el custom field) y poner el host en `NG_ALLOWED_HOSTS`. **Pendiente, no probado todavía.**

## Publicarlo en AWS Amplify Hosting
Basado en el spike de Nicolas Molina (Angular SSR con Express en Amplify). Una app de Amplify por rol, las dos desde este repo y rama:

| App | Variables de entorno |
|---|---|
| preview (la que abre el UVE) | `APP_ROLE=preview`, `DOTCMS_URL`, `DOTCMS_AUTH_TOKEN` (solo lectura), `DOTCMS_SITE_ID` |
| public | `APP_ROLE=public` y las mismas tres de dotCMS |

- `amplify.yml` escribe esas variables a `.env` en el build (Amplify no se las pasa al compute de apps que no son Next.js) y corre `npm run build:amplify`, que arma `.amplify-hosting/` con `scripts/amplify-postbuild.mjs`.
- `amplify/compute-entry.cjs` levanta el servidor en :3000 y pasa el host de CloudFront a `host`; `src/server.ts` ya acepta `*.amplifyapp.com`.
- **PIM aparte (más realista):** una tercera app de Amplify con `APP_ROLE=pim` (sin variables de dotCMS) despliega solo el PIM mock (`scripts/amplify-pim.mjs`). En las apps public y preview, `PIM_URL=https://<host-del-pim>`: llaman a la API por red con `x-api-key`, y "Open in PIM" lleva a ese host.
- Sin `PIM_URL`, el PIM mock corre dentro del mismo servidor en `/pim` (misma API key). En el lab, `demo.sh` sigue usando el PIM aparte en :4300.
- Probar el paquete en local: `npm run build:amplify && PORT=3999 npm run start:amplify`.
- Después del primer deploy: poner `PREVIEW_URL` y `PUBLIC_URL` con las URLs `https://main.<id>.amplifyapp.com` en el `seed.*.env` del ambiente y volver a correr el seed, para que el UVE abra la app de Amplify.

## Adaptarlo a otro cliente
- **Textos, páginas y productos:** `PAGES` en `seed/seed.mjs` y `pim/products.json`.
- **Marca:** `src/app/app.html` (header y footer) y `src/indexFile.html` (title).
- **Qué es nativo y qué es VTL:** el mapa en `src/app/dotcms/pages/page/page.ts`. Todo tipo que no esté en el mapa cae en el renderer VTL/HTML (un `Proxy` con valor por defecto).
- Mantener el prefijo `Demo*` evita chocar con los tipos de un cliente si se siembra en un env compartido.

## Archivos
- `src/server.ts`: `APP_ROLE` (public/preview), CSP `frame-ancestors`, proxy `/data/page` (fuerza LIVE y solo acepta `url` y `languageId`), proxy de assets y `/data/pim/:sku`, que llama a la API del PIM con su key (`PIM_URL`, `PIM_API_KEY`).
- `pim/server.mjs`: **PIM mock como API REST aparte** (:4300, sin dependencias). `GET /api/products` y `GET /api/products/:sku` devuelven JSON y piden el header `x-api-key` (por defecto `demo-pim-key`). `GET /products/:sku` es la pantalla del PIM a la que lleva "Open in PIM". Los datos están en `pim/products.json`.
- `src/app/demo/`: `banner`, `text-image-section` y `product-specs` (nativos), `vtl-section` (renderer VTL/HTML genérico) y `renderer-badge` (etiquetas que solo se ven en edición).
- `src/app/dotcms/pages/page/page.ts`: mapa content type → componente y `?stage=day1`.
- `seed/`: `seed.mjs`, `seed.env.example` (`seed.env` no se versiona) y `vtl/` (archivos VTL que el seed sube al site).
- Guion de la demo: `DEMO.md`.
