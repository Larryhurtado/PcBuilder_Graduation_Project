# Contexto del proyecto para el asistente de frontend

Documento para el asistente de IA (y para Larry) que construye `apps/web`. Resume qué se va a construir, qué se decidió y cómo habla el frontend con el backend. Se puede pegar completo como contexto.

**Convención de estados:**
- **[Decidido]**: acordado entre Erick y Larry; no cambiar sin hablar con ellos.
- **[Propuesto]**: sugerencia razonable que Erick todavía no ha implementado ni confirmado. Úsala para empezar con datos simulados.

**Regla de oro:** cuando Erick publique los esquemas Zod en `packages/contracts`, **esos esquemas mandan** sobre lo que dice este documento. Los datos simulados (MSW) deben ajustarse a ellos.

---

## 1. Qué es el proyecto

**Agregador y Validador de Hardware**: trabajo de grado de Ingeniería de Sistemas (UNIAJC, Cali). Plataforma web, en español, con dos funciones:

1. **Asistente de ensamblaje (armador):** el usuario elige piezas de un PC y el sistema valida la compatibilidad (reglas RC-01 a RC-08), calcula el consumo en vatios y recomienda la fuente de poder.
2. **Mostrador de ofertas** de tiendas locales colombianas (C.C. Pasarela en Cali, C.C. Unilago en Bogotá). Cada oferta lleva a un botón de **WhatsApp** (enlace `wa.me`). No hay pagos ni envíos: la compra se acuerda por WhatsApp.

Los vendedores son empresas que publican ofertas eligiendo **Categoría → Marca → Modelo** de una base maestra de componentes (así no escriben especificaciones a mano). Un comercio solo puede publicar si está **verificado**.

**Actores:** visitante (sin sesión), cliente (`buyer`), vendedor (`seller`), administrador (`admin`). **Esta semana no se construye ninguna pantalla de administrador.**

**Equipo:** Erick Guapacha (backend, base de datos, motor de compatibilidad) y Larry Hurtado (frontend). Monolito modular en el backend.

---

## 2. Alcance de esta entrega

**[Decidido]** Entrega local (todo en el computador de cada uno), enfocada en **comprador y vendedor**: 19 de las 27 historias de usuario. Sin despliegue y sin pruebas E2E.

| Nivel | Historias | Qué incluye |
|---|---|---|
| 1. Comprador | HU-01, 03, 04, 05, 06, 08, 09, 10, 11, 12 y autenticación | Inicio, buscador, catálogo con filtros y orden, ficha técnica, armador con validación, consumo, selector de piezas compatibles, WhatsApp, registro e inicio de sesión |
| 2. Publicar ofertas | HU-02, 22, 23, 25, 20, 21 | Ofertas destacadas en inicio, convertirse en vendedor, perfil del negocio, WhatsApp oficial, publicar en cascada con fotos |
| 3. Gestión del vendedor | HU-19, 18, 17 | Inventario, interruptor de visibilidad, panel de métricas |
| 4. Extra (solo si sobra tiempo) | HU-15, 16, 14, 13, 07 | Directorio y perfil de tienda, favoritos, armados guardados, enlace compartible y PDF |

**Fuera de alcance esta semana (no construir):** carga de documentos de verificación (HU-24), panel y revisión del administrador (HU-26), pantalla de bloqueo por verificación como flujo completo (HU-27), recuperación de contraseña, rutas `/admin/*`.

**[Decidido] La verificación del vendedor está simulada.** El backend tiene un comando de desarrollo que aprueba una tienda. El frontend solo muestra el **estado** de verificación (chip y mensaje) y bloquea "Publicar producto" si no está aprobada. Los botones "Guardar", "Compartir enlace" y "Descargar cotización" del armador, mientras no existan (nivel 4), se muestran **deshabilitados** con el texto "Próximamente" **[Propuesto]**.

---

## 3. Decisiones tomadas

1. **[Decidido] Fuentes de verdad:** el *Diseño Integral del Sistema* para lo técnico; la *Ruta Scrum* para las historias de usuario y sus criterios de aceptación. Ante una contradicción, manda el Diseño.
2. **[Decidido] Entorno:** local, sin Docker. Node.js 22 LTS. Erick usa PostgreSQL 18 instalado en Windows. Larry no necesita PostgreSQL mientras use datos simulados.
3. **[Decidido] 8 categorías de componente:** `cpu`, `motherboard`, `ram`, `gpu`, `psu`, `case`, `cooler`, `storage`. No existen monitor, sistema operativo ni periféricos en el MVP.
4. **[Decidido] Rutas sin tildes:** `/armador` (no `/builder`), `/catalogo`, `/vendedor/verificacion`.
5. **[Decidido] Sesión:** token de acceso JWT de **15 minutos** y token de refresco de **7 días** en cookie `HttpOnly` (rotatorio). Ver sección 6.
6. **[Decidido] Precios** como **enteros en pesos colombianos (COP)**, sin decimales. Fechas en ISO 8601 UTC; se muestran en zona `America/Bogota`.
7. **[Decidido] El motor de compatibilidad corre en el navegador** (paquete `@hw/compat-engine`, JavaScript puro) para respuesta instantánea. El servidor vuelve a validar solo al guardar o compartir (nivel 4).
8. **[Decidido] Resultado de cada regla en tres estados visibles** (más uno interno): compatible, incompatible, **no verificable** (falta un dato en la base) y no aplica (no se muestra). Un dato faltante **nunca** se muestra como compatible.
9. **[Decidido] Contrato primero:** Erick publica el esquema Zod de cada endpoint **antes** de programarlo. Larry construye cada pantalla con MSW y apaga los simulados cuando el endpoint real exista.
10. **[Decidido] Pruebas unitarias obligatorias** en cada historia (ver sección 12). Sin CI ni E2E esta semana.
11. **[Decidido] Los diseños de pantalla los hizo Stitch (Google).** Son referencia visual: se reconstruyen como componentes React con Tailwind, no se pega el HTML exportado tal cual.
12. **[Decidido] Responsive y accesibilidad:** 360, 768 y 1280 px sin desplazamiento horizontal; las tablas pasan a tarjetas en móvil; contraste AA; botones táctiles de al menos 44 px; **el estado de compatibilidad siempre con icono y texto, nunca solo color**.
13. **[Decidido] Reparto de ramas:** una rama por historia, PR revisado por el otro, fusión a `main` el mismo día.

---

## 4. Stack del frontend

**[Decidido]** React + Vite + Tailwind CSS, JavaScript (sin TypeScript; los tipos salen de los esquemas Zod y de JSDoc).

| Necesidad | Biblioteca |
|---|---|
| Rutas con guardas por rol | `react-router` |
| Estado del servidor (caché, reintentos, paginación) | `@tanstack/react-query` |
| Estado del armado en curso | `zustand` con persistencia en `sessionStorage` |
| Formularios | `react-hook-form` + `@hookform/resolvers/zod` + `zod` |
| Datos simulados en desarrollo y pruebas | `msw` |
| Pruebas | `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` |
| Gráfico del panel (se puede recortar) | `recharts` |
| PDF de cotización (solo nivel 4) | `jspdf` |

**Estructura de `apps/web/src`** **[Decidido]**:

```
app/        router, guardas por rol, layout, proveedores
features/   una carpeta por módulo: home, catalog, builder, account, seller, verification, stores
shared/     UI kit, cliente HTTP, hooks, utilidades (formatCOP, buildWhatsAppUrl…)
mocks/      handlers de MSW por endpoint (se comparten entre el navegador y las pruebas)
```

Paquetes del monorepo que el frontend importa:
- `@hw/compat-engine`: reglas de compatibilidad, consumo y restricciones (lo programa Erick).
- `@hw/contracts`: esquemas Zod de peticiones y respuestas y códigos de error (lo publica Erick).

---

## 5. Cómo se comunica con el backend

**Convenciones [Decidido salvo donde se indica]:**

| Tema | Convención |
|---|---|
| Prefijo y versión | `/api/v1`. JSON en UTF-8. |
| Dirección local **[Propuesto]** | API en `http://localhost:3000`, web en `http://localhost:5173`. En Vite se configura un **proxy** de `/api` hacia el puerto 3000, así el frontend llama siempre a rutas relativas (`/api/v1/...`) y no hay problemas de CORS. |
| Autenticación | Cabecera `Authorization: Bearer <accessToken>`. El refresco viaja en cookie, por lo que las llamadas a `/auth/*` usan `credentials: 'include'`. |
| Errores | Siempre `{ "code": "STORE_NOT_VERIFIED", "message": "…", "details": {…}, "requestId": "…" }` con el código HTTP adecuado (400, 401, 403, 404, 409, 422, 429). El frontend decide el mensaje según `code`, no según `message`. |
| Paginación | Por cursor: parámetros `limit` y `cursor`; respuesta `{ "items": [...], "nextCursor": "…" \| null }`. |
| Precios | Enteros en COP (`priceCop: 849000`). Se muestran con separador de miles: `$849.000`. |
| Fechas | ISO 8601 UTC en el JSON. |
| Identificadores | UUID para entidades de negocio; los códigos de categoría son texto. |
| Campos | camelCase en el JSON. |
| Valores desconocidos | `null`, nunca `0`. Un `null` en una especificación significa "dato no verificable". |

### Códigos de error de negocio y mensaje al usuario

| `code` | HTTP | Mensaje al usuario |
|---|---|---|
| `STORE_NOT_VERIFIED` | 403 | Aún no puedes publicar productos hasta que tu negocio sea verificado. |
| `OFFER_DUPLICATE` | 409 | Ya tienes publicado este producto en ese estado. |
| `COMPONENT_NOT_FOUND` | 404 | El producto no está disponible en el catálogo. |
| `FILE_REJECTED` | 422 | El archivo debe ser PDF, JPG o PNG de hasta 5 MB. (Para fotos: JPG o PNG.) |
| `ROLE_FORBIDDEN` | 403 | No tienes permiso para esta acción. |
| `TOKEN_EXPIRED` | 401 | La sesión expiró; se renueva con el refresco. |
| `RATE_LIMITED` | 429 | Demasiados intentos. Intenta de nuevo en unos minutos. |
| `EMAIL_TAKEN` **[Propuesto]** | 409 | Ya existe una cuenta con ese correo. |
| `INVALID_CREDENTIALS` **[Propuesto]** | 401 | Correo o contraseña incorrectos. |
| `UNAUTHENTICATED` **[Propuesto]** | 401 | Debes iniciar sesión para continuar. |
| `VALIDATION_ERROR` **[Propuesto]** | 400 o 422 | Mostrar los errores por campo que vengan en `details`. |

---

## 6. Autenticación y sesión

**[Decidido]**
- El **token de acceso** (JWT, 15 min) se guarda **solo en memoria** (no en `localStorage`).
- El **token de refresco** (7 días) lo pone el servidor en una cookie `HttpOnly`; el frontend no lo ve.
- Al cargar la aplicación, se llama a `POST /auth/refresh`; si responde con un token, se restaura la sesión; si responde 401, el usuario es visitante.
- Ante `401 TOKEN_EXPIRED` en cualquier llamada: se llama **una sola vez** a `/auth/refresh`, se actualiza el token y se reintenta la petición. Si el refresco falla, se cierra la sesión y se redirige a `/ingresar`.
- **No decodifiquen el JWT** para mostrar datos: usen `GET /me`.
- Los roles son `buyer`, `seller` y `admin`. Las guardas del router usan el rol del usuario.
- Al convertirse en vendedor (`POST /seller/convert`), la respuesta trae un **token nuevo con rol vendedor**: hay que reemplazar el token en memoria.

**Reglas de los formularios de cuenta [Decidido]:** correo con formato válido; contraseña de **8 a 72 caracteres con al menos una letra y un número** (es la regla de `registerBodySchema`, que manda; antes decía 10); nombre de 2 a 120 caracteres; el registro exige `acceptTerms: true` y la versión de la política la fija el servidor (`PRIVACY_POLICY_VERSION`, no se envía).

---

## 7. Datos del catálogo: forma de un componente

**[Implementado: esquema `componentSchema` en `@hw/contracts`; `GET /components/{id}` y `GET /catalog/search?q=` ya responden con esta forma]** Las especificaciones llegan en un objeto `specs` **plano por categoría**, en camelCase. Un dato desconocido es `null`. Los valores de los ejemplos de este documento son ilustrativos, salvo los de la sección 13.

```jsonc
{
  "id": "uuid",
  "category": "gpu",              // cpu | motherboard | ram | gpu | psu | case | cooler | storage
  "brand": "MSI",
  "model": "…",
  "displayName": "…",
  "version": 1,                   // versión del dato en la Base Maestra
  "specs": { "tdpW": 160, "lengthMm": 244, "slotWidth": 2.0, "interface": "PCIe 4.0", "memoryGb": 8, "powerConnectors": { "pcie_8_pin": 1 } }
}
```

**Campos de `specs` por categoría** (nombres tomados de las columnas de la base):

| Categoría | Campos |
|---|---|
| `cpu` | `socket`, `tdpW`, `cores`, `threads`, `baseClockGhz`, `boostClockGhz`, `memoryTypes` (lista, p. ej. `["DDR5"]`), `hasIntegratedGraphics` |
| `motherboard` | `socket`, `formFactor` (ATX, Micro ATX, Mini-ITX, EATX), `chipset`, `ramType` (DDR4/DDR5), `ramSlots`, `ramMaxGb`, `m2Slots` |
| `ram` | `ramType`, `speedMhz`, `modulesQty`, `capacityGb` (del kit completo), `formFactor`, `casLatency` |
| `gpu` | `tdpW`, `lengthMm`, `slotWidth`, `interface`, `memoryGb`, `powerConnectors` |
| `psu` | `wattageW`, `formFactor`, `efficiencyRating`, `modular`, `connectors` |
| `case` | `formFactor`, `supportedMbFormFactors` (lista), `supportedPsuFormFactors` (lista o `null`), `maxGpuLengthMm`, `maxCoolerHeightMm` |
| `cooler` | `heightMm`, `waterCooled`, `radiatorMm`, `sockets` (lista de sockets que soporta) |
| `storage` | `storageType` (SSD/HDD), `interface` (NVMe/SATA), `capacityGb`, `formFactor` |

**Importante para la interfaz:**
- **No hay imágenes de componentes ni de ofertas en los datos de demostración.** Usar una imagen de relleno por categoría (icono) cuando `coverImageUrl` sea `null`.
- Algunos datos faltan a propósito (en la base real, la altura máxima de disipador solo está en el 36 % de las cajas y el formato de fuente en el 19 %). El frontend debe soportar `null` y mostrar "no verificable".

---

## 8. Motor de compatibilidad (`@hw/compat-engine`)

**[Implementado en `packages/compat-engine`: RC-01 a RC-08, 97 pruebas.]** Exporta `evaluate`, `constraintsFor`, `evaluateCandidate`, `estimateWatts`, `defaultParams`, `resolveParams`, `slotForCategory` y `STATUS` (`ok`, `fail`, `unknown`, `not_applicable`).

**Para el selector "+ Elegir componente" (HU-06) use `evaluateCandidate`:** `evaluateCandidate(category, specs, build)` devuelve `{ status: 'ok' | 'fail' | 'unknown', results }` para una pieza candidata. Se ocultan las `fail` y las `unknown` se muestran con la etiqueta "no verificable". Así el filtrado se hace en el navegador con las especificaciones que ya trae `GET /offers?includeSpecs=true`, sin llamar a `/compat/constraints`. `constraintsFor(category, build)` devuelve los filtros para el servidor, con las claves `socket`, `ram_type`, `form_factor`, `cooler_socket`, `max_height_mm`, `max_length_mm`, `supports_form_factor`, `min_gpu_length_mm`, `min_cooler_height_mm` y `min_wattage_w`.

```js
import { evaluate, constraintsFor, estimateWatts } from '@hw/compat-engine';

// Un armado: cada ranura con las especificaciones planas de la pieza elegida (sección 7)
const build = { cpu, motherboard, ram, gpu, psu, pcCase, cooler, storage }; // todas opcionales

const result = evaluate(build, params);
// {
//   results: [{ code: 'RC-05', status: 'ok' | 'fail' | 'unknown' | 'not_applicable',
//               severity: 'error' | 'warning', parts: ['gpu','case'], message: '…' }],
//   summary: { incompatible: n, unknown: n, ok: n },
//   estimatedWatts: 300,
//   recommendedPsuW: 400
// }

const filters = constraintsFor('motherboard', build);
// p. ej. { socket: 'AM5', ram_type: 'DDR5' } → se pasan como filtros a GET /offers
```

Nota: la ranura de la caja se llama `pcCase` en el armado (porque `case` es palabra reservada). El estado interno `ok/fail/unknown` se muestra en pantalla como **Compatible / Incompatible / No verificable**.

**Reglas del MVP:**

| Código | Regla |
|---|---|
| RC-01 | Socket de la CPU = socket de la placa |
| RC-02 | Tipo de RAM = tipo que soporta la placa |
| RC-03 | Módulos del kit ≤ ranuras de la placa y capacidad ≤ máximo de la placa |
| RC-04 | Factor de forma de la placa ∈ formatos que soporta la caja |
| RC-05 | Longitud de la GPU ≤ máximo de la caja |
| RC-06 | Altura del disipador ≤ máximo de la caja |
| RC-07 | Socket de la CPU ∈ sockets que soporta el disipador |
| RC-08 | Potencia de la fuente ≥ consumo estimado × 1,25 |

(RC-09 a RC-12 quedan fuera de esta semana.)

**Consumo:** `estimatedWatts = TDP de la CPU + TDP de la GPU + 75`. `recommendedPsuW = ceil(estimatedWatts × 1,25 / 50) × 50`. Ejemplo: 65 + 160 + 75 = 300 W → 375 → **400 W recomendados**. Los valores 75, 1,25 y 50 son parámetros en la base; el motor trae los mismos valores por defecto.

**Mensajes de incompatibilidad** deben incluir las medidas: por ejemplo "La GPU mide 338 mm y la caja admite 330 mm". Un dato faltante se muestra como "No verificable: falta {dato}; confírmalo con la tienda".

**Selector de piezas compatibles (HU-06):** al pulsar "+ Elegir componente", se calculan los filtros con `constraintsFor` y se piden las ofertas con esos filtros. Las piezas con datos faltantes **no se ocultan**: se muestran con la etiqueta "no verificable". Si no hay alternativas compatibles, se avisa y se sugiere cambiar una pieza.

---

## 9. Endpoints que usa el frontend

Las formas de petición y respuesta están **[Propuestas]** hasta que Erick publique los esquemas. Las rutas, el acceso y el uso vienen del Diseño Integral **[Decidido]**.

### Nivel 1: comprador

| Método y ruta | Acceso | Uso | HU |
|---|---|---|---|
| `GET /catalog/search?q=` | Público | Buscador global con sugerencias | 03 |
| `GET /components/{id}` | Público | Ficha técnica: especificaciones, versión, fuente | 12 |
| `GET /offers` | Público | Catálogo con filtros, orden y paginación | 02, 09, 10, 12 |
| `GET /offers/featured` | Público | Ofertas destacadas del inicio | 02 |
| `GET /offers/{id}` | Público | Detalle de una oferta | 08, 12 |
| `POST /compat/constraints` | Público | Filtros del selector (opcional: también se calculan en el navegador). **Implementado** | 06 |
| `POST /compat/validate` | Público | Validación de autoridad (opcional). **Implementado** | 04, 05 |
| `POST /events` | Público | Registrar vista o clic a WhatsApp | 08 |
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Ver sección 6 | Sesión | 13 |
| `GET /me` | Autenticado | Usuario actual | 13 |

**`POST /events` [Implementado]:** cuerpo `{ offerId, type }` con `type` = `view` o `whatsapp_click` (`eventBodySchema` de `@hw/contracts`). Responde siempre **204 sin cuerpo**, incluso si el evento se descarta por repetido (misma sesión: 30 min para vistas, 10 min para clics). Acepta `application/json` y `text/plain` (para `navigator.sendBeacon`). Oferta no pública → 404; cuerpo inválido → 422; exceso de peticiones → 429 `RATE_LIMITED`. El clic a WhatsApp debe registrarse antes de abrir el enlace `wa.me`.

**`GET /offers`: parámetros** **[Implementado. `offersQuerySchema` de `@hw/contracts` es el mismo esquema que usa la API: se puede reutilizar en el frontend. Los filtros técnicos exigen `category`; las piezas con el dato desconocido no se ocultan; el `cursor` es opaco y solo vale con el mismo `sort`; `includeSpecs=true` agrega `component.specs`. También funcionan `GET /offers/featured` y `GET /offers/{id}`. Respuestas: `offerListResponseSchema`, `featuredOffersResponseSchema` y `offerDetailSchema`.]**

| Parámetro | Valores |
|---|---|
| `category` | una de las 8 categorías |
| `brandId` | id numérico de marca |
| `componentId` | para listar las ofertas de un componente (ficha) |
| `q` | texto libre |
| `minPrice`, `maxPrice` | enteros COP |
| `condition` | `new` o `used` |
| `city`, `commercialCenter`, `storeId` | texto o UUID |
| `socket`, `ram_type`, `form_factor`… | filtros técnicos (los mismos que devuelve `constraintsFor`; los nombres exactos los fija `@hw/contracts`) |
| `sort` | `price_asc`, `price_desc`, `newest` |
| `limit`, `cursor` | paginación |
| `includeSpecs` **[Propuesto]** | `true` para traer `component.specs` en cada oferta (lo necesita el armador para evaluar sin pedidos extra) |

**Filtros por atributos técnicos [Implementado].** Todos exigen `category` (sin ella, `422 VALIDATION_ERROR`); un filtro que no corresponde a la categoría consultada se ignora; **una pieza con el dato desconocido (`null`) nunca se oculta** (se muestra como "no verificable"); los valores inválidos o fuera de rango dan `422`. La respuesta, el orden y el cursor no cambian. Los de lista aceptan `a,b` o el parámetro repetido (`?x=a&x=b`), hasta 20 valores de 60 caracteres, y no distinguen mayúsculas, espacios ni guiones (`Micro ATX` = `micro-atx`); los booleanos son `true` o `false`; el nombre del parámetro es el del atributo de `specs` con prefijo `min`/`max` en los rangos.

| Categoría | Parámetro | Tipo | Atributo (`specs`) |
|---|---|---|---|
| CPU | `socket` | lista | `socket` (ya existía) |
| CPU | `minCores`, `minThreads` | mínimo (entero, 1–256 / 1–512) | `cores`, `threads` |
| CPU | `minBaseClockGhz`, `minBoostClockGhz` | mínimo (decimal, hasta 10) | `baseClockGhz`, `boostClockGhz` |
| CPU | `maxTdpW` | máximo (entero, 1–1500) | `tdpW` |
| CPU | `memoryTypes` | lista (admite alguno) | `memoryTypes` |
| CPU | `hasIntegratedGraphics` | `true`/`false` | `hasIntegratedGraphics` |
| Placa | `socket`, `form_factor`, `ram_type` | lista (ya existían) | `socket`, `formFactor`, `ramType` |
| Placa | `chipset` | lista | `chipset` |
| Placa | `minRamSlots` (1–16), `minRamMaxGb`, `minM2Slots` (1–10) | mínimo | `ramSlots`, `ramMaxGb`, `m2Slots` |
| RAM | `ram_type` | lista (ya existía) | `ramType` |
| RAM | `minCapacityGb`, `minSpeedMhz` | mínimo | `capacityGb`, `speedMhz` |
| RAM | `modulesQty` | lista de enteros | `modulesQty` |
| RAM | `maxCasLatency` | máximo (1–100) | `casLatency` |
| RAM | `form_factor` | lista | `formFactor` |
| GPU | `minMemoryGb` | mínimo (1–256) | `memoryGb` |
| GPU | `maxSlotWidth` | máximo (decimal, hasta 10) | `slotWidth` |
| GPU | `maxTdpW` | máximo | `tdpW` |
| GPU | `interface` | lista | `interface` |
| GPU | `max_length_mm` | máximo (ya existía) | `lengthMm` |
| Fuente | `min_wattage_w` | mínimo (ya existía) | `wattageW` |
| Fuente | `efficiencyRating`, `modular`, `form_factor` | lista | `efficiencyRating`, `modular`, `formFactor` |
| Caja | `form_factor` | lista | `formFactor` |
| Caja | `supports_form_factor`, `min_gpu_length_mm`, `min_cooler_height_mm` | (ya existían) | `supportedMbFormFactors`, `maxGpuLengthMm`, `maxCoolerHeightMm` |
| Disipador | `cooler_socket`, `max_height_mm` | (ya existían) | `sockets`, `heightMm` |
| Disipador | `waterCooled` | `true`/`false` | `waterCooled` |
| Disipador | `radiatorMm` | lista de enteros | `radiatorMm` |
| Almacenamiento | `storageType`, `interface`, `form_factor` | lista | `storageType`, `interface`, `formFactor` |
| Almacenamiento | `minCapacityGb` | mínimo | `capacityGb` |

`form_factor` ahora aplica al formato propio de la categoría (placa, RAM, fuente, caja o almacenamiento); en CPU, GPU y disipador no hace nada. `maxTdpW` y `minCapacityGb` sirven en dos categorías (CPU/GPU y RAM/almacenamiento). No hay pares mínimo y máximo del mismo atributo, así que no existe el caso de un rango invertido. No se agregaron índices: con el volumen actual la consulta no lo necesita. Fuera de esta tarea (no están en la base): caché L3, serie e "incluye disipador" de la CPU, y la vista previa de la ficha.

**Forma de una oferta en el listado** **[Propuesto]**:

```json
{
  "offerId": "uuid",
  "priceCop": 849000,
  "condition": "new",
  "warrantyMonths": 12,
  "publishedAt": "2026-11-10T15:04:05Z",
  "coverImageUrl": null,
  "imagesCount": 0,
  "component": { "id": "uuid", "category": "cpu", "brand": "AMD", "model": "7600",
                 "displayName": "AMD Ryzen 5 7600", "specs": { "socket": "AM5", "tdpW": 65, "memoryTypes": ["DDR5"] } },
  "store": { "id": "uuid", "name": "TecnoPasarela Cali", "city": "Cali", "department": "Valle del Cauca",
             "commercialCenter": "C.C. Pasarela", "whatsappE164": "+573000000001", "logoUrl": null }
}
```

**`imagesCount`** (entero, 0 o más) es el total de fotos de la oferta, para mostrar "+N fotos" sin pedir el detalle (`coverImageUrl` sigue siendo la primera). **`store.logoUrl`** es el logo de la tienda (URL lista para usar) o `null` si no subió uno (mostrar iniciales). Ambos salen en `GET /offers`, `GET /offers/featured` y `GET /offers/{id}`.

`GET /offers/{id}` añade `description`, `images` y, en `store`, `address`, `latitude`, `longitude`.

**`POST /events` [Propuesto]:** cuerpo `{ "offerId": "uuid", "type": "view" | "whatsapp_click" }`, respuesta `204`. Se envía con `navigator.sendBeacon` (cuerpo JSON como `Blob` con tipo `application/json`) para que no se pierda al abrir WhatsApp.

**Auth [Implementado].** Esquemas en `@hw/contracts`: `registerBodySchema`, `loginBodySchema`, `authResponseSchema`, `meResponseSchema` (se pueden reutilizar en los formularios con react-hook-form).

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /auth/register` | `{ email, password, fullName, acceptTerms: true }` (la versión de la política la fija el servidor; no se envía rol) | `201 { accessToken, expiresIn, user }` + cookie de refresco |
| `POST /auth/login` | `{ email, password }` | `200 { accessToken, expiresIn, user }` + cookie de refresco |
| `POST /auth/refresh` | (cookie) | `200 { accessToken, expiresIn, user }` + cookie rotada |
| `POST /auth/logout` | (cookie) | `204` (siempre; borra la cookie) |
| `GET /me` | encabezado `Authorization: Bearer <accessToken>` | `200 { user }` |

`user` = `{ id, email, fullName, role }`. Reglas de la clave al registrarse: 8 a 72 caracteres, al menos una letra y un número. Errores propios: `EMAIL_TAKEN` (409), `INVALID_CREDENTIALS` (401, mismo mensaje para clave errónea y correo inexistente), `ROLE_FORBIDDEN` (403, cuenta deshabilitada), `UNAUTHENTICATED` (401, sin token, token inválido o refresco inválido), `TOKEN_EXPIRED` (401, token de acceso vencido: refrescar), `RATE_LIMITED` (429). Límites: **login** cuenta solo los intentos *fallidos* (iniciar sesión bien no gasta cupo): 10 por correo y 50 por IP cada 15 min; **refresh** no limita lo que sale bien ni las visitas sin cookie, solo 60 refrescos con cookie inválida por IP cada 15 min, y un 429 ahí **no borra la cookie** (no cerrar la sesión del usuario por un 429: reintentar más tarde); **register** y **reset**, 20 cada 15 min por IP. La cookie `refresh_token` es `HttpOnly`, `SameSite=Lax`, ruta `/api/v1/auth`, 7 días; cada refresco la rota, y reusar una ya usada cierra todas las sesiones de la cuenta. Las peticiones con cookie necesitan `credentials: 'include'` (con el proxy de Vite `/api` funciona sin más).

**Cuenta y recuperación de contraseña [Implementado].** Esquemas en `@hw/contracts`: `updateMeBodySchema`, `changePasswordBodySchema`, `deleteAccountBodySchema`, `forgotBodySchema`, `resetBodySchema`.

| Ruta | Acceso | Cuerpo → respuesta |
|---|---|---|
| `PATCH /me` | Autenticado | `{ fullName }` (2 a 120, sin espacios sobrantes) → `200 { user }` |
| `POST /me/password` | Autenticado | `{ currentPassword, newPassword }` → `204`. La actual incorrecta da `401 INVALID_CREDENTIALS` (no es sesión vencida: el cliente no debe refrescar ni cerrar sesión por este 401). Cierra **todas las demás sesiones** y entrega una cookie de refresco nueva a este dispositivo, así que quien cambia la contraseña sigue dentro. Límite: 20 intentos cada 15 minutos por IP. |
| `DELETE /me` | Autenticado | `{ password }` → `204` y borra la cookie de refresco. Anonimiza la cuenta (correo, nombre y contraseña), cierra todas las sesiones y borra los favoritos. **Los armados ya guardados siguen abiertos por su enlace pero sin dueño** (`isOwner` pasa a `false` para todos). Solo cuentas de comprador: una cuenta de vendedor o administrador recibe `403 ROLE_FORBIDDEN` ("Las cuentas de vendedor se eliminan por medio de soporte."). El correo queda libre para registrarse de nuevo. |
| `POST /auth/forgot` | Público | `{ email }` → `200 {}` **igual exista o no la cuenta** (y no envía nada si no existe). Máximo **5 por hora por IP** (`429 RATE_LIMITED`). |
| `POST /auth/reset` | Público | `{ token, password }` → `204`. Token inválido, vencido o ya usado → `400 INVALID_RESET_TOKEN`. El enlace **vale 15 minutos** y sirve una vez; pedir otro deja sin efecto los anteriores; al restablecer se cierran todas las sesiones. |

El correo lleva el enlace `{WEB_URL}/restablecer?token=…` (por defecto `http://localhost:5173`). **Sin proveedor configurado** el mensaje se escribe en la consola donde corre `npm run dev:api` (ahí se copia el enlace). Con las variables `SMTP_*` (Gmail con contraseña de aplicación) los correos salen de verdad; el frontend no cambia. Un 401 de `/me/password` o `/me` con la contraseña mal puesta debe mostrarse como error del formulario.

**Ciudad preferida [Implementado].** `GET /me`, el login y el registro devuelven `user.preferredCity` (`null` si no eligió; el campo es opcional en `userSchema`). `PATCH /me` acepta `{ preferredCity }` (junto con `fullName` o solo): una de `preferredCities` de `@hw/contracts` (**Cali, Bogotá, Barranquilla, Medellín**, con esa ortografía) o `null` para quitarla; cualquier otra da `422`. **La API solo la guarda**: no reordena `GET /offers`; el frontend la usa para preseleccionar el filtro `city`. La lista se amplía en `@hw/contracts` sin tocar la base.

**Catálogo con ciudad preferida [Implementado].** `GET /offers` con sesión pone **primero las ofertas de la `preferredCity`** de la persona y después el resto, de más reciente a más antigua. Solo con el orden por defecto (`newest`): con `sort=price_asc` o `price_desc` se respeta ese orden, y si se envía el filtro `city` no cambia nada. Sin sesión, con un token vencido o inválido, o sin ciudad elegida, el catálogo responde igual que siempre (un token vencido **no** da 401 aquí: se trata como visitante). La paginación por `cursor` funciona igual, pero **un cursor solo vale con el mismo modo**: el de una consulta sin ciudad no sirve con ella (`422`), así que si la persona inicia o cierra sesión a mitad del scroll hay que reiniciar la lista. `GET /offers/featured` no cambia.

**Otros cambios de esta entrega.**
- **`GET /me/builds`:** cada armado trae además `summary` (`{ incompatible, unknown, ok }`), `recommendedPsuW` y `parts` (`[{ category, displayName }]`, en orden de categoría), calculados con una sola lectura del catálogo para toda la lista. Son `null` o vacíos si algún componente del armado ya no existe. Ya no hace falta pedir el detalle de cada uno.
- **`GET /stores?commercialCenter=`:** filtra por centro comercial, sin distinguir mayúsculas.
- **`series`:** `GET /components/{id}` ahora trae `series` (p. ej. `"Ryzen 5 7000"`, o `null`). Existe para todas las categorías. **No hay en la base** caché L3 ni "incluye disipador" de las CPU: esos datos habría que cargarlos desde la fuente (BuildCores OpenDB) antes de poder mostrarlos o filtrarlos.
- **Dato corregido:** el Ryzen 5 5600 y el Core i5-12400F ya no figuran con gráficos integrados, así que el filtro "sin gráficos integrados" devuelve CPU. **El Ryzen 7 7800X3D sí tiene gráficos integrados** (Radeon Graphics de 2 unidades de cómputo, según la ficha oficial de AMD), igual que el Ryzen 5 7600, por eso quedan en `true`.
- **Valores de los filtros en la base de hoy:** `modular` = `Full` y `Non-Modular` (no existe `Semi-Modular`); formato de caja = `ATX Mid Tower` y `Mini ITX Tower` (no hay `ATX Full Tower` ni `ATX Mini Tower`); formato de almacenamiento = solo `M.2-2280`; eficiencia = `80+ Gold` y `80+ Bronze`. Los filtros aceptan cualquier texto, así que los valores que faltan funcionarán cuando se cargue un catálogo más completo; con los datos de hoy no devolverán piezas conocidas.

**Direcciones de las fotos.** Los campos `coverImageUrl`, `images[].url` y `logoUrl` son **URL completas listas para usar**. Con las fotos en disco son relativas (`/storage/...`, que el proxy de Vite reenvía a la API); con Cloudinary son absolutas (`https://res.cloudinary.com/...`) y vienen con formato y calidad automáticos. No hay que anteponerles nada. El flujo de subida (`presign` → `PUT` → crear) no cambia.

**Ofertas destacadas:** `GET /offers/featured` ahora acepta `includeSpecs=true` (igual que `GET /offers`), así que el inicio puede usarlo.

**Respuestas del motor:** las reglas de `results` pueden traer `message: null` y `parts` (categorías implicadas); `ruleResultSchema` lo acepta (con `null`, omitido o texto), así que ya no se rechaza la respuesta de `/compat/validate` ni la `evaluation` de los armados.

**Directorio de comercios [Implementado]: `GET /stores`** (público, para "Comercios verificados" del inicio). Parámetros opcionales: `q` (texto en el nombre comercial, mínimo 2 caracteres), `city` (ciudad, sin distinguir mayúsculas) y `limit` (1 a 50, por defecto 12). Respuesta `{ items: [{ id, name, description, logoUrl, department, city, commercialCenter, address, whatsappE164, offersCount }] }` (`publicStoresResponseSchema` en `@hw/contracts`). Solo salen comercios **verificados**, ordenados por cantidad de ofertas visibles (de más a menos) y luego por nombre; nunca se expone la razón social ni el NIT. `logoUrl` es `null` mientras no haya carga de logos. Si la forma que usan los datos simulados es distinta, avisen y se ajusta el contrato.

**`GET /stores/{id}` [Implementado]** (público): devuelve exactamente un ítem de `publicStoreSchema` (`publicStoreParamsSchema` valida el id), con el mismo `offersCount` que el listado. Responde `404 STORE_NOT_FOUND` ("No encontramos ese comercio.") si el id no existe **o** el comercio no está verificado (pendiente, con corrección, rechazado o suspendido): es el mismo 404 en todos los casos, para no revelar si existe uno sin verificar. Un id que no es GUID da `422 VALIDATION_ERROR`. `GET /stores` y `GET /stores/{id}` comparten un límite de 120 peticiones por minuto por IP (`429 RATE_LIMITED`). `GET /offers?storeId=…` de un comercio sin verificar devuelve `{ items: [], nextCursor: null }`, nunca ofertas. Siguen pendientes (sin bloquear): horario de atención, carga de logo, conteos de ofertas por categoría de la tienda y un total de resultados en `GET /offers`.

**Corrección en `@hw/compat-engine`:** `evaluateCandidate('case', …)` siempre devolvía `ok` porque filtraba las reglas por la ranura `pcCase` y las reglas nombran la pieza `case`. Ya está corregido (una caja que no admite la GPU, la placa o el disipador da `fail`, y con la altura de disipador desconocida da `unknown`). Pueden volver a usar `evaluateCandidate` también para las cajas y retirar `candidateStatus`.

**Compatibilidad en el servidor [Implementado].** Las dos rutas son públicas (120 peticiones por minuto por IP) y **no aceptan especificaciones del cliente**: se envían solo `{ category, componentId }` y el servidor carga las especificaciones del catálogo. Máximo una pieza por categoría. Esquemas: `validateBodySchema`, `constraintsBodySchema`, `validateResponseSchema`, `constraintsResponseSchema`.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /compat/validate` | `{ items: [{ category, componentId }] }` | `{ results, summary, estimatedWatts, recommendedPsuW, items: [{ category, componentId, brand, model, displayName }] }` (el mismo cálculo de `evaluate` más los nombres de las piezas) |
| `POST /compat/constraints` | `{ category, items }` | `{ category, constraints }` (las claves son las de los filtros de `GET /offers`) |

Un componente inexistente da `404 COMPONENT_NOT_FOUND` (con `details.componentId`) y uno en otra categoría `422 VALIDATION_ERROR`. El navegador sigue calculando con `@hw/compat-engine`; el servidor es la validación de autoridad al guardar.

**Armados guardados, enlace compartible y favoritos [Implementado].** Esquemas en `@hw/contracts`: `saveBuildBodySchema`, `savedBuildResponseSchema`, `buildListResponseSchema`, `shareCodeParamsSchema`, `wishlistResponseSchema`.

| Ruta | Acceso | Uso |
|---|---|---|
| `POST /builds` | Con sesión o sin ella | Guardar un armado. Cuerpo `{ name?, items: [{ category, componentId, offerId? }], draft? }` → `201 { build, evaluation }`. Con sesión queda en la cuenta; **sin sesión queda anónimo** y solo se abre con su enlace (30 por hora por IP). |
| `GET /builds/{shareCode}` | Público | Abrir un armado compartido (10 letras y números). Con `Authorization` dice si es del lector (`build.isOwner`). Devuelve la evaluación **actual** del motor. |
| `POST /builds/{shareCode}/clone` | Autenticado | "Editar copia": copia el armado a la cuenta (`name + " (copia)"`) → `201 { build, evaluation }`. |
| `GET /me/builds` | Autenticado | Lista: `{ items: [{ id, name, shareCode, estimatedWatts, totalPriceCop, itemCount, createdAt, updatedAt }] }`. |
| `PUT /me/builds/{id}` | Dueño | Reemplaza nombre y piezas (mismo cuerpo que `POST`) → `{ build, evaluation }`. |
| `DELETE /me/builds/{id}` | Dueño | `204`; el enlace deja de funcionar. |
| `GET /me/wishlist` | Autenticado | `{ items: [{ componentId, category, brand, model, displayName, minPriceCop, offersCount, addedAt }] }`. |
| `PUT /me/wishlist/{componentId}` | Autenticado | Agrega a favoritos (idempotente) → `204`. |
| `DELETE /me/wishlist/{componentId}` | Autenticado | Quita (idempotente) → `204`. |

- **Validación al guardar:** el servidor vuelve a evaluar. Con incompatibilidades responde `422 BUILD_INCOMPATIBLE` con `details.incompatible: [{ code, message }]`, **salvo que se envíe `draft: true`**, que lo guarda como borrador (la `evaluation` de la respuesta trae el aviso). Los datos faltantes (`unknown`) no impiden guardar.
- **Precios:** el cliente nunca envía precios. Si una pieza lleva `offerId`, el servidor guarda el precio de esa oferta en ese momento (`unitPriceCop`); el total es la suma de esos precios y **no cambia aunque la oferta cambie después**. Una oferta pausada o de otro componente se rechaza (`404` / `422`).
- **`build`:** `{ id, name, shareCode, estimatedWatts, totalPriceCop, createdAt, updatedAt, isOwner, items: [{ category, componentId, brand, model, displayName, offerId, unitPriceCop }] }`.
- **PDF de la cotización:** se genera en el navegador (ADR-12) con los datos de `GET /builds/{shareCode}`; la API no lo produce.
- `GET /me/builds`, `PUT`, `DELETE` y los favoritos piden sesión; con token vencido responden `401 TOKEN_EXPIRED` (refrescar y reintentar).

### Niveles 2 y 3: vendedor

| Método y ruta | Acceso | Uso | HU |
|---|---|---|---|
| `POST /seller/convert` | Cliente | Convertirse en vendedor: `{ legalName, tradeName }` → `201 { store, accessToken }` | 25 |
| `GET /seller/store` | Vendedor | Perfil del negocio | 22, 23 |
| `PATCH /seller/store` | Vendedor | Actualizar perfil, ubicación y WhatsApp | 22, 23 |
| `GET /seller/verification/status` | Vendedor | Estado de verificación | 27 |
| `GET /catalog/brands?category=` | Vendedor | Marcas de la categoría (paso 1 de la cascada) | 20 |
| `GET /catalog/models?category=&brandId=` | Vendedor | Modelos de la marca (paso 2) | 20 |
| `GET /components/{id}` | Público | Al elegir el modelo se cargan sus especificaciones | 20 |
| `POST /seller/offers/images/presign` | Vendedor verificado | Preparar la subida de una foto | 21 |
| `POST /seller/offers` | Vendedor verificado | Crear la oferta | 20, 21 |
| `GET /seller/offers` | Vendedor | Inventario | 19 |
| `PATCH /seller/offers/{id}` | Vendedor verificado, dueño | Editar precio y datos | 19 |
| `PATCH /seller/offers/{id}/visibility` | Vendedor verificado, dueño | Activar o pausar: `{ "status": "active" \| "paused" }` | 18 |
| `DELETE /seller/offers/{id}` | Vendedor, dueño | Baja lógica | 19 |
| `GET /seller/analytics/summary?from=&to=` | Vendedor | Métricas del panel | 17 |

**Todo el bloque del vendedor está [Implementado] en la API.** Los esquemas Zod están en `@hw/contracts` y se pueden reutilizar en los formularios: `convertBodySchema`, `updateStoreBodySchema`, `createOfferBodySchema`, `updateOfferBodySchema`, `visibilityBodySchema`, `presignBodySchema`, `analyticsSummaryQuerySchema` (y los de respuesta: `storeSchema`, `sellerOfferSchema`, `analyticsSummarySchema`…). Todas las rutas piden `Authorization: Bearer <accessToken>`.

**Formas y comportamiento:**

- **Convertirse (`POST /seller/convert`):** solo una cuenta `buyer`; responde `201 { accessToken, expiresIn, user, store }`. **Hay que reemplazar el token en memoria** por el nuevo (rol `seller`). Una cuenta que ya es vendedora recibe 403.
- **Razón social y NIT bloqueados:** con la verificación en revisión (`pending_review`), aprobada o suspendida, `PATCH /seller/store` responde `409 STORE_FIELDS_LOCKED` si intenta cambiar `legalName` o `nit` (enviar el mismo valor que ya tienen no cuenta como cambio y el resto del perfil se edita normal). Sin verificación enviada, con correcciones solicitadas o rechazada sí se pueden cambiar.
- **Tienda (`store`):** `{ id, legalName, tradeName, nit, description, logoUrl, whatsappE164, department, city, address, commercialCenter, latitude, longitude, openingHours, isVerified }`. `GET` y `PATCH /seller/store` responden `{ store }`. En `PATCH` se envían solo los campos que cambian (al menos uno); `whatsappE164` va como `+573XXXXXXXXX`, `nit` como `900123456-7`; `department`, `city`, `address`, `whatsappE164` y `nit` no aceptan `null` porque la verificación los exige.
- **Estado de verificación:** `{ status, submittedAt, reviewerNote, deadlineAt, canReapplyAt }`, con `status` ∈ `not_submitted | pending_review | correction_requested | approved | rejected | suspended`. **En esta entrega no hay pantalla de carga de documentos:** la aprobación se simula en desarrollo con `npm run dev:approve-store -- <correo>` (`docs/configuracion.md`). Hasta entonces `POST/PATCH` de ofertas y las fotos responden `403 STORE_NOT_VERIFIED`; el inventario y la baja sí funcionan.
- **Cascada:** `GET /catalog/brands?category=gpu` → `{ items: [{ id, name }] }`; `GET /catalog/models?category=gpu&brandId=3` → `{ items: [{ componentId, model, displayName }] }`. Con el `componentId` elegido se llama a `GET /components/{id}` para mostrar las especificaciones.
- **Subida de fotos (mismo flujo que tendrá producción):** (1) `POST /seller/offers/images/presign` con `{ fileName, mimeType: "image/jpeg" | "image/png", sizeBytes }` devuelve `{ uploadUrl, storageKey }`; (2) el navegador hace `PUT` del archivo **crudo** a `uploadUrl` con `Content-Type` igual al `mimeType` y el encabezado `Authorization`; responde `204`; (3) al crear o editar la oferta se envía la lista de `storageKey` (la primera es la portada). Máximo **5 fotos** de hasta **5 MB**; se valida el contenido real, no solo la extensión (`422 FILE_REJECTED`). Las fotos se ven en `/storage/<storageKey>` (el proxy de Vite ya lo reenvía a la API).
- **Oferta del vendedor (`offer`):** `{ offerId, status, priceCop, condition, warrantyMonths, description, publishedAt, updatedAt, component: { id, category, brand, model, displayName }, images: [{ key, url, position }] }`. `GET /seller/offers` → `{ items }`; `POST` (201), `PATCH` y `PATCH .../visibility` → `{ offer }`; `DELETE` → `204`. `POST` recibe `{ componentId, priceCop, condition, warrantyMonths?, description?, imageKeys? }` (garantía 0, sin descripción y sin fotos por defecto). `PATCH` solo cambia `priceCop`, `warrantyMonths`, `description` e `imageKeys`; para otro producto o estado (nuevo/usado) se publica otra oferta.
- **Errores propios:** `409 OFFER_DUPLICATE` (mismo producto y mismo estado ya publicado), `404 COMPONENT_NOT_FOUND`, `404 NOT_FOUND` (oferta inexistente o de otro comercio), `422 VALIDATION_ERROR` (foto ajena, repetida o no subida), `422 FILE_REJECTED`, `403 STORE_NOT_VERIFIED`.
- **Resumen del panel:** `GET /seller/analytics/summary?from=AAAA-MM-DD&to=AAAA-MM-DD` → `{ totals: { views, whatsappClicks, activeOffers, pausedOffers }, daily: [{ day, views, whatsappClicks }] }`. Sin parámetros: últimos 7 días terminando hoy (hora de Colombia); para 30 días se envía `from` 29 días antes de `to`. Máximo 90 días. `daily` trae todos los días del rango (con ceros); las ofertas activas y pausadas son las de hoy.

**Portal del vendedor, entrega de noviembre [Implementado].**

*Perfil de la tienda (`PATCH /seller/store`, todos opcionales; `null` los quita salvo `catalogPaused`):*
- **`openingHours`:** objeto con los días en inglés `monday` … `sunday`; cada uno es `{ open: "09:00", close: "18:00" }` (24 horas, `close` después de `open`) o `null` (ese día cierra); un día ausente = sin información. Más `notes` (texto libre, hasta 200). Un día con otro nombre, una hora mal escrita o con campos de más da `422`. Sale igual en `GET /seller/store` y en el perfil público (`GET /stores/{id}` y `GET /stores`). Esquema: `openingHoursSchema`.
- **`whatsappTemplate`:** hasta 300 caracteres; puede llevar `{producto}`, `{precio}` y `{plataforma}` (cualquier otro marcador entre llaves da `422`). **Viaja en cada oferta** (`offer.store.whatsappTemplate`, `null` si la tienda no tiene plantilla: usar el mensaje estándar) y en el perfil público.
- **`contactEmail`** (correo, se guarda en minúsculas) y **`website`** (debe empezar por `http://` o `https://`): visibles en el perfil público.
- **`catalogPaused: true`** pausa **todo el catálogo**: ninguna oferta de la tienda aparece en el catálogo, en la ficha ni en el conteo del directorio, **sin cambiar el estado de cada oferta**; al volver a `false` cada una queda como estaba (las que ya estaban pausadas siguen pausadas). El vendedor sigue viendo su inventario completo.
- **`lowStockThreshold`:** entero de 1 a 1000, o `null` = sin alerta (también viene en `GET /seller/store`). Cuando una oferta **activa con control de existencias** baja a ese número o menos **sin llegar a 0** (al editarla o al importar un CSV), el vendedor recibe una notificación `offer_low_stock` con `data.offerId` y `data.stock`. Sale **una sola vez**: mientras siga en el rango no se repite; si se repone por encima del umbral y vuelve a bajar, avisa otra vez. Llegar a 0 sigue siendo el aviso de agotada. Crear una oferta con poco stock no avisa. Solo dentro de la plataforma (no hay WhatsApp).
- **Logo** (no exige verificación): `POST /seller/store/logo/presign` `{ fileName, mimeType, sizeBytes }` → `{ uploadUrl, storageKey }`; `PUT` del archivo crudo a `uploadUrl` (JPG o PNG, hasta 5 MB, `FILE_REJECTED` si no lo es de verdad); luego `PATCH /seller/store { logoKey: storageKey }` y la tienda devuelve `logoUrl`. Otro `logoKey` reemplaza al anterior (se borra del almacenamiento) y `logoKey: null` lo quita. Un logo que no se subió o es de otra tienda da `422`.
- **`GET /support`** (público): `{ whatsappE164 }` con el número de soporte de la plataforma, `null` si no está configurado (variable `SUPPORT_WHATSAPP_E164`).

*Inventario (`/seller/offers`):*
- **Existencias y SKU:** `POST` y `PATCH` aceptan `stock` (entero de 0 a 1.000.000, o `null` = sin control de existencias) y `sku` (hasta 60 caracteres, o `null`). La oferta del vendedor trae `sku`, `stock` y `outOfStock`. **Con `stock: 0` la oferta se oculta sola del catálogo** (sigue `active` en el inventario, con `outOfStock: true`) y vuelve al reponer. La primera vez que llega a 0 el vendedor recibe una notificación.
- **Borradores:** `POST` con `draft: true` guarda la oferta **sin publicar** (`status: "draft"`) y **sin exigir comercio verificado**; también se puede editar sin verificar. Activarla con `PATCH /seller/offers/{id}/visibility { status: "active" }` la publica (ahí sí exige verificación, `403 STORE_NOT_VERIFIED`); un borrador no se puede "pausar" (`422`). Un borrador ocupa la combinación producto + estado (`409 OFFER_DUPLICATE` al duplicar) y cuenta en `totals.draftOffers` del panel.
- **Exportar:** `GET /seller/offers/export.csv` → CSV (UTF-8 con BOM, para Excel) con las columnas `componentId, product, brand, category, condition, priceCop, warrantyMonths, stock, sku, status, description` (`inventoryCsvColumns`). Las celdas que empiezan por `= + - @` se escriben como texto.
- **Importar:** `POST /seller/offers/import` con el CSV **como texto** (`Content-Type: text/csv`, hasta 1 MB y 500 filas; 20 por hora por IP). Columnas obligatorias: `componentId`, `condition` (`new` o `used`), `priceCop`; opcionales: `warrantyMonths`, `stock` (vacío = sin control), `sku`, `status` (`active` por defecto, `paused` o `draft`) y `description`; `product`, `brand` y `category` se ignoran. Acepta coma o punto y coma (Excel en español). Si el producto + estado ya está publicado se **actualiza**; si no, se **crea**. **Es todo o nada:** si alguna fila tiene errores no se guarda ninguna y responde `422` con `details.errors: [{ line, column, message }]` (línea del archivo, hasta 50 errores). Con `?dryRun=true` solo valida y cuenta. Respuesta `200 { dryRun, total, created, updated, unchanged }`: `updated` son las filas que cambian algo de una oferta existente y `unchanged` las que coinciden con lo ya guardado (no se tocan). Cada error de `details.errors` es `{ line, column, code, message }` con **`code` estable** (`importErrorCodes`: `REQUIRED`, `INVALID_COMPONENT_ID`, `INVALID_CONDITION`, `INVALID_PRICE`, `INVALID_WARRANTY`, `INVALID_STOCK`, `INVALID_SKU`, `INVALID_STATUS`, `INVALID_DESCRIPTION`, `INVALID_VALUE`, `DUPLICATE_ROW`, `UNKNOWN_COMPONENT`) y `message` ya en español. Exige comercio verificado. Lo exportado se puede volver a importar tal cual.

*Notificaciones (la campana, solo vendedores):*
- `GET /seller/notifications?unread=true&limit=20` → `{ items: [{ id, kind, title, body, data, createdAt, read }], unreadCount }`, de la más reciente a la más antigua.
- `POST /seller/notifications/{id}/read` y `POST /seller/notifications/read-all` → `204`. Una notificación de otra persona da `404`.
- `kind` hoy: `offer_out_of_stock` (`data.offerId`), `offer_low_stock` (`data.offerId`, `data.stock`) y `store_approved` (`data.storeId`, que deja `npm run dev:approve-store`). No hay envío por correo todavía.

*Métricas:*
- **`GET /seller/analytics/summary`** ahora trae `previous: { from, to, totals: { views, whatsappClicks } }`, el periodo inmediatamente anterior y de la misma duración, así que no hace falta la segunda llamada; y `totals.draftOffers`.
- **`GET /seller/analytics/top-offers?from=&to=&limit=`** (`limit` 1–20, por defecto 5; mismo rango por defecto que el resumen) → `{ items: [{ offerId, views, whatsappClicks, displayName, category, priceCop, status }] }`, ordenado por clics y luego por vistas. `status` puede ser `deleted` si la oferta se dio de baja después de recibir eventos.
- **`GET /seller/analytics/by-hour?from=&to=`** → `{ hours: [{ hour, views, whatsappClicks }] }` con las **24 horas** (0 a 23, hora de Colombia), con ceros donde no hubo eventos.

**Validaciones que el frontend repite con Zod [Decidido]:**

| Campo | Regla |
|---|---|
| Precio | entero mayor que 0, hasta 12 dígitos |
| Garantía | entero de 0 a 120 meses |
| Descripción de la oferta y del negocio | hasta 1000 caracteres |
| Razón social | 2 a 200 caracteres |
| Nombre comercial | 2 a 120 caracteres |
| WhatsApp | el usuario escribe un celular colombiano de 10 dígitos que empieza en 3 (`^3\d{9}$`); se envía como E.164 `+57XXXXXXXXXX` |
| Fotos | máximo 5 por oferta |

---

## 10. Botón de WhatsApp

**[Decidido]** Enlace `https://wa.me/<número E.164 sin el signo +>?text=<mensaje codificado con encodeURIComponent>`. No hay API de WhatsApp.

Mensaje prellenado (el usuario puede editarlo antes de enviar):

> Hola, vi tu publicación de {producto} a {precio} COP en {plataforma}. ¿Sigue disponible?

Ejemplo: número `+573000000001` → `https://wa.me/573000000001?text=Hola%2C%20vi%20tu%20publicaci%C3%B3n%20de%20…`.

Flujo: al hacer clic, primero se envía el evento `whatsapp_click` con `sendBeacon` y luego se abre el enlace. Debe lograrse en **máximo 2 clics** desde la tarjeta o la ficha (idealmente 1). El nombre de la plataforma lo define una constante del frontend.

---

## 11. Pantallas y rutas

**Esta semana [Decidido]:**

| Ruta | Pantalla | Acceso | HU |
|---|---|---|---|
| `/` | Inicio: botón destacado hacia el armador y ofertas destacadas | Todos | 01, 02 |
| `/armador` | Asistente de ensamblaje | Todos | 04, 05, 06, 11 |
| `/catalogo` | Catálogo con filtros y orden | Todos | 03, 09, 10, 11 |
| `/producto/:id` | Ficha técnica y ofertas por tienda | Todos | 08, 12 |
| `/ingresar`, `/registro` | Autenticación | Visitante | 13 |
| `/vender` | Solicitud para convertirse en vendedor | Cliente | 25 |
| `/vendedor` | Panel de métricas | Vendedor | 17 |
| `/vendedor/inventario` | Inventario, precio editable, interruptor de visibilidad | Vendedor | 18, 19 |
| `/vendedor/publicar` | Publicación asistida en 4 pasos | Vendedor verificado | 20, 21 |
| `/vendedor/negocio` | Identidad, ubicación y WhatsApp | Vendedor | 22, 23 |
| `/vendedor/verificacion` | **Solo el estado** de verificación (sin carga de documentos) | Vendedor | 27 |
| `/terminos`, `/privacidad`, `/atribucion` | Páginas estáticas | Todos | Ley 1581 |
| `*` | No encontrado y fallo de conexión con botón de reintento | Todos | |

**Nivel 4 (si sobra tiempo):** `/armado/:codigo`, `/tiendas`, `/tiendas/:id`, `/cuenta`, `/cuenta/armados`, `/cuenta/favoritos`.

**Barra superior persistente:** logo, buscador global con sugerencias, enlaces al catálogo y al armador, y acceso a iniciar sesión o al panel de vendedor.

### Armador (la pantalla más importante)

- **Resumen superior:** estado global (incompatibles, no verificables, compatibles), consumo estimado en vatios y fuente recomendada.
- **8 ranuras** (CPU, placa base, RAM, GPU, almacenamiento, fuente, caja, disipador). Vacía: botón "+ Elegir componente". Llena: imagen (o relleno), nombre, tienda, precio COP, estado de reglas, "Cambiar" y "Quitar".
- **Selector de piezas:** panel lateral (pantalla completa en móvil) con solo piezas compatibles, filtros, orden y tarjetas con "Agregar".
- **Avisos de reglas:** lista con estado, piezas involucradas y explicación con medidas.
- **Total** en COP y botón de WhatsApp por pieza.
- **Estados:** vacío (invitar a empezar por procesador o placa), cargando (esqueletos), sin resultados compatibles, error de red (reintentar).
- El armado vive en `zustand` persistido en `sessionStorage`, así no se pierde al recargar.

**Criterios de aceptación del armador:** (1) al elegir un procesador AM5, el selector de placas muestra solo socket AM5; (2) al combinar placa DDR5 con RAM DDR4 aparece "RC-02 incompatible" señalando ambas piezas; (3) el consumo es la suma de los TDP más 75 W y la fuente recomendada se redondea hacia arriba a múltiplos de 50 W; (4) a 360 px no hay desplazamiento horizontal.

### Panel del vendedor

- Barra del negocio con el **chip de estado de verificación** (color y texto).
- Indicadores: visitas a ofertas, clics a WhatsApp, ofertas activas y pausadas; selector de 7 o 30 días y gráfico diario.
- **Bloqueo:** si el estado no es `approved`, "Publicar producto" aparece deshabilitado con el aviso exacto *"Aún no puedes publicar productos hasta que tu negocio sea verificado"* y un enlace a `/vendedor/verificacion`.
- **Publicar, 4 pasos:** (1) Categoría → Marca → Modelo en cascada, (2) precio, estado, garantía y descripción, (3) hasta 5 fotos, (4) revisión y publicación.
- El interruptor de visibilidad oculta la oferta del catálogo **de inmediato**.

### Mensajes por estado de verificación (pantalla de estado)

| Estado | Mensaje |
|---|---|
| `not_submitted` | Verificación pendiente. (Esta semana la carga de documentos no existe: indicar que la verificación se aprueba en modo demostración.) |
| `pending_review` | Tu solicitud está en revisión. Tiempo estimado: 3 a 5 días hábiles (máximo 15). |
| `correction_requested` | Nota del administrador y plazo de 15 días. |
| `rejected` | Motivo y fecha desde la cual puede volver a solicitar. |
| `approved` | Negocio verificado, con la fecha. |
| `suspended` | Tu cuenta de vendedor está deshabilitada. |

Mensaje de confianza que debe aparecer en la plataforma: **la verificación confirma que el negocio existe, no garantiza el cumplimiento de sus ofertas.**

---

## 12. Pruebas unitarias del frontend

**[Decidido]** Una historia no está terminada sin sus pruebas en verde.

| Qué | Cómo | Meta |
|---|---|---|
| Utilidades: `formatCOP`, `buildWhatsAppUrl` (número E.164 y mensaje codificado), validadores Zod | Vitest | ≥ 80 % de líneas |
| Almacén del armado (agregar, cambiar, quitar, persistir en sesión) | Vitest | ≥ 80 % de líneas |
| Componentes: indicador de compatibilidad (icono y texto), tarjeta de oferta, filtros, ranura del armador, aviso de reglas, formulario en cascada, interruptor de visibilidad | Testing Library | Todo componente con comportamiento propio |
| Páginas principales: armador (el conflicto aparece y desaparece), catálogo (filtros y orden), inicio de sesión, publicar oferta | Testing Library + MSW | Un flujo por pantalla |

Convenciones:
- Los `handlers` de MSW viven en `src/mocks/` y se usan **tanto en el navegador (desarrollo) como en las pruebas**.
- Todos los datos simulados deben cumplir los esquemas de `@hw/contracts`.
- Probar los tres estados del indicador de compatibilidad y el caso de `null` (no verificable).

---

## 13. Datos de demostración para simulados y pruebas

Datos reales de la base ya construida (todos ficticios salvo las piezas de hardware, que vienen de BuildCores OpenDB, licencia CC BY-NC-SA 4.0). **Hay que mostrar la atribución en `/atribucion`, en el pie del sitio y en la ficha técnica:**

> Data from BuildCores OpenDB (https://github.com/buildcores/buildcores-open-db), licensed under CC BY-NC-SA 4.0.

**Cuentas** (contraseña de todas: `Demo#2026`):

| Correo | Rol | Observación |
|---|---|---|
| `comprador1@demo.test`, `comprador2@demo.test` | `buyer` | |
| `vendedor1@demo.test` | `seller` | TecnoPasarela Cali, **verificada**, 10 ofertas |
| `vendedor2@demo.test` | `seller` | Unilago Gaming, **verificada**, 12 ofertas (una pausada) |
| `vendedor3@demo.test` | `seller` | ComputoSur, pendiente de revisión |
| `vendedor4@demo.test` | `seller` | HardwarePlus, corrección solicitada |
| `vendedor5@demo.test` | `seller` | ElectroNova, suspendida |
| `admin@demo.test` | `admin` | No tiene pantallas esta semana |

**Tiendas verificadas (las únicas que aparecen en el catálogo público):**

| Tienda | Ciudad | Dirección | WhatsApp |
|---|---|---|---|
| TecnoPasarela Cali | Cali (Valle del Cauca) | Local 214, C.C. Pasarela | `+573000000001` |
| Unilago Gaming | Bogotá (Bogotá D.C.) | Local 305, C.C. Unilago | `+573000000002` |

**Catálogo semilla: 28 componentes** (4 CPU, 5 placas, 4 RAM, 3 GPU, 3 fuentes, 3 cajas, 3 disipadores, 3 SSD). Ejemplos con su precio de demostración:

| Pieza | Precio (COP) | Tienda |
|---|---|---|
| AMD Ryzen 5 7600 (AM5, 65 W, DDR5) | 849.000 y 879.000 | TecnoPasarela y Unilago |
| AMD Ryzen 7 7800X3D | 1.699.000 | Unilago |
| AMD Ryzen 5 5600 (AM4, 65 W, DDR4) | 529.000 | TecnoPasarela |
| Placa B650M para AM5 | 589.000 | TecnoPasarela |
| Placa B550 para AM4 | 479.000 | TecnoPasarela |
| Kit DDR5 32 GB (2×16) | 469.000 | TecnoPasarela |
| Kit DDR4 16 GB usado | 189.000 | TecnoPasarela |
| RTX 4060 Ti 8 GB | 1.950.000 | TecnoPasarela |
| RTX 4070 SUPER 12 GB | 3.050.000 | Unilago |
| Fuente modular 750 W | 489.000 | TecnoPasarela |
| Caja ATX | 429.000 | TecnoPasarela |
| Caja Mini-ITX compacta | 589.000 | Unilago |

**Casos de prueba del motor** (sirven también para las pruebas de la interfaz):

| Caso | Armado | Resultado esperado |
|---|---|---|
| CP-01 | Ryzen 5 7600, MSI PRO B650M-P, DDR5-6200 32 GB, RTX 4060 Ti, RM750, Corsair 4000D, AK400, NV3 1 TB | RC-01, 02, 04, 05, 06, 07 y 08 compatibles. Consumo **300 W**, fuente recomendada **400 W** |
| CP-02 | Ryzen 5 5600 (AM4) con placa B650M (AM5) | RC-01 incompatible (socket) |
| CP-03 | Memoria DDR4 con placa DDR5 | RC-02 incompatible (tipo de RAM) |
| CP-04 | Placa Micro ATX en caja NR200P (solo Mini-ITX) | RC-04 incompatible (factor de forma) |
| CP-05 | Caja sin dato de altura de disipador | RC-06 **no verificable** (no "compatible") |
| CP-06 | CPU Ryzen 5 7600 elegida | El selector de placas muestra solo socket AM5 |

---

## 14. Plan de Larry para la semana (16 al 22 de noviembre)

| Día | Qué construye | Hito |
|---|---|---|
| Lun 16 | Proyecto Vite + Tailwind + Vitest + Testing Library + MSW. Pasar colores, tipografías y espaciados de Stitch a la configuración de Tailwind. Router con todas las rutas vacías y guardas por rol. Diseño base responsive y barra superior. | `npm test` en verde; rutas navegables |
| Mar 17 | Componentes base en React a partir de Stitch. `formatCOP` y `buildWhatsAppUrl` con pruebas. Inicio y buscador (datos simulados). Catálogo con filtros, orden y paginación. | Catálogo con datos simulados |
| Mié 18 | **Armador** completo (almacén, motor en el navegador, 8 ranuras, resumen, avisos). Al final del día, apagar los simulados del catálogo y conectarlo a la API real. | Armador marca "RC-02 incompatible" al mezclar DDR5 y DDR4 |
| Jue 19 | Ficha técnica. Selector "+ Elegir componente" que muestra solo piezas compatibles. "Agregar al armador" desde el catálogo. `/ingresar` y `/registro` con sesión. | **Nivel 1 completo** |
| Vie 20 | `/vender`, `/vendedor/negocio`, chip de verificación. Asistente de publicación en cascada (4 pasos) con datos simulados hasta la tarde. | Un cliente se convierte en vendedor y publica una oferta |
| Sáb 21 | Inventario (precio editable e interruptor), panel de métricas, revisión responsive a 360 px, estados vacío, cargando y de error. | Nivel 2 completo; nivel 3 terminado o avanzado |
| Dom 22 | Integración con el backend, corrección de errores, pruebas y cobertura, README y guion de demostración. | Entrega |

**Fechas en que Erick entrega contratos y endpoints** (de lo que depende Larry):
- Mar 17: `@hw/compat-engine` listo y `@hw/contracts` con el DTO de componentes y los errores.
- Mié 18: `GET /catalog/search`, `GET /components/{id}`, `GET /offers` (y `featured`, `{id}`), `POST /compat/*`, `POST /events`.
- Jue 19: `POST /auth/*` y `GET /me`.
- Vie 20: `/seller/*`, `GET /catalog/brands` y `/models`, subida de fotos y `GET /seller/verification/status`.
- Sáb 21: `PATCH /seller/offers/{id}/visibility`, baja y `GET /seller/analytics/summary`.

**Si el ritmo no alcanza, se recorta en este orden:** nivel 4, panel de métricas (HU-17) e interruptor (HU-18), inventario completo (queda el listado), varias fotos (queda una).

**No se recorta:** el catálogo con filtros, el botón de WhatsApp, el armador con selector de piezas compatibles, la autenticación y la publicación asistida.

---

## 15. Pendientes y dudas abiertas

| # | Tema | Quién lo resuelve |
|---|---|---|
| 1 | **Las pantallas de Stitch aún no están en el repositorio.** Ponerlas en `docs/design/` (HTML/Tailwind y capturas). | Larry |
| 2 | Confirmar el repositorio compartido en GitHub (el de Larry) con `main` protegida. | Larry |
| 3 | Confirmar puertos y el proxy de Vite (propuesta: API en 3000, web en 5173). | Erick y Larry |
| 4 | Forma final de las respuestas (secciones 7 y 9): vendrá de `@hw/contracts`. | Erick |
| 5 | Firma exacta de `evaluate` y `constraintsFor` y forma del armado (sección 8). | Erick, martes 17 |
| 6 | Si el motor recibe los parámetros (75, 1,25, 50) o usa valores por defecto. | Erick |
| 7 | Nombres exactos de los filtros técnicos de `GET /offers` (el Diseño usa `socket` y `ram_type`). | Erick |
| 8 | Nombre público de la plataforma para el mensaje de WhatsApp y el encabezado. | Larry y Erick |

---

## 16. Documentos del repositorio

- `docs/plan-de-desarrollo.md`: plan general por fases y decisiones que resuelven contradicciones.
- `docs/plan-semana-1.md`: plan de la primera semana con la estrategia de pruebas.
- `docs/contexto-frontend.md`: este documento.
- Diseño Integral del Sistema (PDF): arquitectura, modelo de datos, endpoints, flujos, seguridad. Es la fuente técnica de mayor autoridad.
- Ruta Scrum (PDF): las 27 historias de usuario y sus criterios de aceptación.
