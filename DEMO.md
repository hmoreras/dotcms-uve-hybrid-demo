# Guion: UVE headless en un frontend híbrido (Angular + VTL)

Para clientes con un frontend propio que todavía renderiza parte del sitio con VTL y que no usan UVE por miedo a la seguridad o al costo de reescribir. Sirve para cualquier cliente con ese perfil. Cómo levantarlo: `README.md`.

## Qué demuestra
| Mensaje | Dónde se ve |
|---|---|
| **UVE apunta a una instancia de preview aislada**, no al sitio público | Mismo build en dos procesos: `APP_ROLE=public` (:4100) y `APP_ROLE=preview` (:4102). UVE de `northpoint.local` → :4102 |
| **El sitio público no se puede enmarcar**; el preview solo desde dotAdmin | :4100 responde `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN`. :4102 responde `frame-ancestors 'self' <origen de dotAdmin>` |
| **Token en el servidor, de un usuario que solo lee** | `frontend-reader@…` con READ. Escribir con su token da **403** (probado). El token vive en `.env` y nunca llega al navegador |
| **El proxy decide, no el navegador** | `/data/page` solo acepta `url` y `languageId`, **fuerza `mode=LIVE`** y registra lo que ignora (`logs/public.log`: `ignored params: mode`) |
| **Los borradores solo existen dentro del editor** | 3 borradores (ver abajo). Se ven en dotAdmin. En :4100, en :4102 abierto directo y forzando `mode=EDIT_MODE` contra el proxy, no aparecen (probado) |
| **Día 1 sin reescribir** | `?stage=day1`: todo menos el banner se pinta desde VTL dentro de Angular, y se edita igual en UVE |
| **Migración por sección** | `DemoTextImageSection` existe como widget VTL **y** como componente Angular, con los mismos campos. El editor no nota el cambio |
| **Widgets nuevos sin desplegar Angular** | `DemoPromoCard` no existe en Angular: se ve en el sitio y se edita en UVE. `DemoCustomHtml`: el marketer pega HTML |
| **Datos externos (PIM) de solo lectura** | El producto: dotCMS guarda solo el SKU. El servidor del app llama a la **API REST del PIM** (:4300, JSON, con API key que el navegador nunca ve) y Angular pinta las specs. En el editor: aviso de solo lectura. En el formulario: custom field "PIM preview" con el link **"Open in PIM"**. El botón no va en la página porque el iframe de UVE no tiene `allow-popups` (no puede abrir pestañas) |
| **Etiquetas solo en edición** | `*dotCMSShowWhen="UVE_MODE.EDIT"`: "Angular component" (rojo) o "VTL section" (amarillo) |

## Borradores sembrados
- `/about`, intro (`DemoRichText`): una línea extra *"New this quarter… (Draft, not published yet.)"*.
- `/about`, 2a sección: título *"Built together with our customers (draft title)"*. El publicado es *"Built with our customers, not just for them"*.
- `/products/sv-200-smart-valve`: "Sustainability at a glance" (`DemoCustomHtml`) **nunca se publicó**.
- Para "resetear" después de una demo en la que se publicaron: borrar las páginas y correr `./demo.sh seed`.

## Objeciones típicas y la respuesta
| Objeción | Respuesta en la demo |
|---|---|
| **"Un query string expondría el modo edición en el sitio público"** | Abrir `http://localhost:4102/about?mode=EDIT_MODE&dotUVE=true&editorMode=edit` **fuera del editor** no activa nada: ni etiquetas, ni borradores, ni scripts del editor. El modo edición solo existe dentro de dotAdmin, que pide login. :4102 solo se deja enmarcar por dotAdmin (y en producción iría detrás de VPN o SSO) |
| **"El token del frontend podría leer borradores"** | Cierto si se expone: en dotCMS no existe un permiso "solo LIVE", y un token READ puede pedir `PREVIEW_MODE`. Por eso el token se queda en el servidor y **el proxy fuerza LIVE**. Decir "token de solo lectura en el servidor + proxy que fuerza LIVE", no "token LIVE-only" |
| **"Cada widget necesita su implementación Angular"** | No: todo tipo sin mapear cae en el renderer VTL/HTML, en el sitio y en el editor (`DemoPromoCard`, `DemoCustomHtml`). Ojo: el fallback oficial del SDK (`CustomNoComponent`) **solo se pinta en modo edición**; en el sitio público la sección queda vacía. Por eso el mapa con valor por defecto |
| **"Hoy pedimos la página dos veces (JSON + render VTL)"** | Con `$dotJSON.put("html", …)` el HTML del widget llega en el mismo Page API. Una sola llamada y, en el editor, se ve el borrador de la sección VTL (con una segunda llamada se vería la versión publicada) |
| **"Marketing igual necesita el back office"** | Sí, y está bien. UVE acerca la edición; workflow, SEO y la creación de páginas nuevas siguen en dotCMS |
| **"No se pueden crear cosas nuevas desde el sitio"** | Contenido dentro de la página sí: se arrastra de la paleta, se llena y queda colocado. Una página nueva (por ejemplo una noticia) nace en el back office. Decirlo con honestidad |
| **"¿Y el botón al PIM dentro de la página?"** | Desde UVE no se puede abrir una pestaña nueva: su iframe tiene `sandbox` sin `allow-popups` y el SDK no trae una acción para abrir URLs externas. El atajo vive en el formulario de la sección. Es feedback válido para producto |
| **"Las imágenes"** | Desde el formulario del banner o la sección: subir o cambiar la imagen. Arrastrar un dotAsset a la página: el renderer genérico lo muestra sin código |

## Publicar: borradores y página
- **Save** en el panel (o la edición inline) guarda un **borrador** del contentlet: se ve en el editor, no en el sitio público.
- El **Publish** de arriba en UVE publica la **página y sus contentlets en borrador** (los que el usuario puede publicar). Funciona porque las páginas usan un container real ("Northpoint Content"); con `SYSTEM_CONTAINER` los borradores se quedan sin publicar.
- Para publicar un solo contentlet sin publicar la página: abrir su formulario completo y usar la acción **Publish** del workflow.
- ⚠️ Publicar `/about` publica los borradores que la demo usa para mostrar la diferencia draft/live. Para volver a tenerlos: borrar la página y correr `./demo.sh seed`.
- Sirve para contenido regulado: editan varias secciones, las ven armadas y publican cuando está aprobado.

## Guion (10 min, pensado para alguien que edita páginas)
1. **"Así se ve su sitio en el editor".** Abrir `/about` en el editor. Es Angular, con etiquetas rojas (Angular) y amarillas (VTL): *"lo VTL sigue funcionando el día 1"*. Mostrar `?stage=day1` en :4100.
2. **Editar.** Cambiar el título del banner inline, mover una sección y abrir el formulario de una sección VTL.
3. **Borradores.** *"Estos cambios no están publicados."* Abrir :4100 en otra pestaña: no aparecen.
4. **Seguridad.** DevTools en :4100: no hay token en el HTML, header `frame-ancestors 'self'`, `logs/public.log` con `ignored params: mode`. Abrir la URL con `?mode=EDIT_MODE…` en :4102 fuera del editor.
5. **Widget nuevo sin deploy.** Bajar hasta "Careers promo" (`DemoPromoCard`). En vivo: arrastrar **Demo Custom HTML**, pegar HTML (por ejemplo generado con IA) y guardar.
6. **Contenido nuevo e imágenes.** Arrastrar un **Demo Text Image Section**, llenarlo y subir una imagen.
7. **Producto con PIM.** Si preguntan cómo llegan los datos: mostrar el JSON de la API (`curl -H 'x-api-key: demo-pim-key' localhost:4300/api/products/NP-VALVE-200`) y `logs/pim.log` registrando cada llamada del app. Abrir `/products/sv-200-smart-valve` en el editor: specs de solo lectura y, al editar la sección, el formulario del placeholder con el "PIM preview" y su link "Open in PIM".
8. **Migración.** `?stage=day1` frente a la vista actual: *"migran sección por sección, cuando quieran"*.

## Verificado (2026-11-26, lab local)
- Sitio público: banner y 3 secciones nativas + 2 secciones VTL. Con `?stage=day1`: banner + 5 VTL.
- Ningún borrador en :4100, ni siquiera pidiendo `mode=EDIT_MODE` al proxy. En `EDIT_MODE` (admin) sí están los 3.
- Imágenes por el proxy `/dA` (200, webp). Headers CSP correctos en :4100 y :4102. Token lector escribiendo: 403.
- Editor (Chrome): carga :4102 con borradores, etiquetas, datos del PIM y el `DemoCustomHtml` en borrador.

## Equipo editorial (no hacer la demo como admin)
- Entrar como `marketer@northpoint.local` (contraseña puesta antes en Settings > Users). Solo ve Site, Content, Digital Assets y Dashboard, y solo el site `northpoint.local`.
- **Publicar directo:** editar una sección y **Publish**. Se ve en el sitio live.
- **Con aprobación:** editar otra sección y **Send for review**. Queda en borrador y el marketer ya no tiene acciones sobre ella.
- Entrar como `reviewer@northpoint.local` (otra ventana de incógnito): Dashboard > **Workflow** muestra la tarea; abrirla y **Approve and publish** (o **Reject**, vuelve a borrador para el marketer).
