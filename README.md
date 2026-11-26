# Agregador y Validador de Hardware

Trabajo de grado de Ingeniería de Sistemas (UNIAJC, Cali). Plataforma web que valida la compatibilidad entre componentes de computador y agrega las ofertas de tiendas locales colombianas, con contacto directo por WhatsApp.

**Equipo:** Larry Hurtado (frontend) y Erick Guapacha (backend, base de datos y motor de compatibilidad).

## Requisitos

- **Node.js 22 o superior** (el proyecto se probó con Node 24 LTS).
- **PostgreSQL 15 o superior** instalado en local (solo para el backend; el frontend puede trabajar con datos simulados).
- Git.

## Primeros pasos

```bash
npm install
# crear el archivo .env en la raíz (ver "Variables de entorno")
npm test                 # pruebas de todos los espacios de trabajo
```

| Comando                 | Qué hace                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run dev:api`       | Arranca la API en `http://localhost:3000` (`/health` y `/ready` para comprobarla).                 |
| `npm run dev:web`       | Arranca el frontend en `http://localhost:5173` (reenvía `/api` a la API).                          |
| `npm test`              | Ejecuta las pruebas unitarias de la API, la web y los paquetes.                                    |
| `npm run test:coverage` | Igual que `npm test`, con informe de cobertura.                                                    |
| `npm run test:perf`     | Carga datos de relleno en una base `…_perf` desechable y mide los listados (ver `tools/perf.mjs`). |
| `npm run lint`          | Revisa el código con ESLint.                                                                       |
| `npm run format`        | Formatea el código con Prettier.                                                                   |

## Variables de entorno

Se definen en un único archivo `.env` en la raíz del repositorio, que **se crea a mano en cada equipo y nunca se sube a git** (tampoco una plantilla). Todas son opcionales salvo `DATABASE_URL` cuando se use la base de datos.

| Variable                                                               | Valor por defecto                      | Para qué                                                                                                                                           |
| ---------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                         | (ninguno)                              | Conexión a PostgreSQL: `postgres://postgres:<clave>@localhost:5432/<nombre>`.                                                                      |
| `PORT`                                                                 | `3000`                                 | Puerto de la API.                                                                                                                                  |
| `CORS_ORIGIN`                                                          | `http://localhost:5173`                | Orígenes permitidos, separados por coma.                                                                                                           |
| `LOG_LEVEL`                                                            | `info`                                 | Nivel de registro de la API.                                                                                                                       |
| `JWT_SECRET`                                                           | (aleatorio por arranque)               | Secreto (mínimo 32 caracteres) para firmar los tokens de acceso. Sin él las sesiones se pierden al reiniciar la API; en producción es obligatorio. |
| `ANALYTICS_SECRET`                                                     | (aleatorio por arranque)               | Secreto (mínimo 16 caracteres) con el que se calcula el hash anónimo de sesión de los eventos.                                                     |
| `WEB_URL`                                                              | primer `CORS_ORIGIN`                   | Dirección del frontend para los enlaces de los correos (recuperar contraseña). En desarrollo el correo se imprime en la consola de la API.         |
| `TRUST_PROXY`                                                          | `0`                                    | Número de proxies delante de la API en producción. Ver "Despliegue".                                                                               |
| `SUPPORT_WHATSAPP_E164`                                                | (ninguno)                              | Número de soporte por WhatsApp de la plataforma (`+573XXXXXXXXX`); lo entrega `GET /support`.                                                      |
| `STORAGE_DIR`                                                          | `storage/` en la raíz                  | Carpeta donde la API guarda las fotos que suben los vendedores (ignorada por git).                                                                 |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | (ninguno)                              | Si están las tres, las fotos se guardan en Cloudinary en vez del disco. Ver "Servicios externos".                                                  |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`                                    | `SMTP_USER`, `PcBuilder`               | Remitente de los correos y nombre que se muestra.                                                                                                  |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`                     | (ninguno), `465`, (ninguno), (ninguno) | Correo por SMTP (Gmail con contraseña de aplicación u otro servidor). Ver "Servicios externos".                                                    |
| `NODE_ENV`                                                             | `development`                          | Entorno de ejecución.                                                                                                                              |
| `VITE_USE_MOCKS`                                                       | `false`                                | `true` hace que el navegador use los datos simulados (MSW) en vez de la API.                                                                       |

### Cómo crear tu `.env`

1. En la **raíz** del repositorio (junto a `package.json`) crea un archivo llamado exactamente `.env`. En PowerShell: `notepad .env` y acepta crearlo.
2. Escribe, cambiando `TU_CLAVE` por la contraseña de tu usuario `postgres`:

   ```
   DATABASE_URL=postgres://postgres:TU_CLAVE@localhost:5432/hardware_validator
   ```

3. Si la clave tiene caracteres especiales, escríbelos codificados: `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`, `%` → `%25`.
4. Sin espacios alrededor del `=` y sin comillas.
5. Comprueba que git lo ignora: `git check-ignore .env` debe imprimir `.env`.

El nombre de la base debe empezar por `hardware_validator`: el comando `db:reset` se niega a tocar cualquier otra.

## Servicios externos (opcionales, con plan gratuito)

Sin configurar nada, todo funciona en local: las fotos van a la carpeta `storage/` y los correos se imprimen en la consola de la API. Para usar servicios reales se agregan variables al `.env` (nunca al chat ni a git):

**Fotos: [Cloudinary](https://cloudinary.com).** Crea una cuenta gratuita, entra al panel (Dashboard) y copia el _Cloud name_, la _API Key_ y el _API Secret_:

```
CLOUDINARY_CLOUD_NAME=tu_nube
CLOUDINARY_API_KEY=123456789012345
CLOUDINARY_API_SECRET=tu_secreto
```

**Correo por SMTP (recomendado, sin dominio): Gmail.** Activa la verificación en dos pasos en tu cuenta de Google, crea una _contraseña de aplicación_ (Cuenta de Google → Seguridad → Contraseñas de aplicaciones) y agrega al `.env`:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=tu_correo@gmail.com
SMTP_PASS=la contraseña de aplicación de 16 letras
MAIL_FROM_NAME=PcBuilder
```

El remitente es `SMTP_USER` salvo que definas `MAIL_FROM_EMAIL`. Gmail permite unos 500 correos al día en cuentas personales. Sirve cualquier otro servidor SMTP (Mailjet, SMTP2GO…) con su host, puerto (465 TLS directo; 587 STARTTLS), usuario y clave. Los correos enviados desde una cuenta gratuita pueden caer en spam; con un dominio propio es más fiable.

Después de guardar el `.env`, comprueba que todo responde (sube y borra una imagen de prueba y comprueba la conexión y las credenciales del correo, sin imprimir secretos):

```bash
npm run check:services
npm run check:services -- --send tu@correo.com
```

La segunda línea envía además un correo de prueba real. Reinicia la API (`npm run dev:api`) para que tome los cambios. Las fotos que ya estaban en `storage/` no se mueven solas a Cloudinary.

## Base de datos

Los scripts de `db/` son la única fuente de verdad del esquema (no se edita la base a mano en pgAdmin). Se ejecutan con `psql`, que se encuentra solo si está en el PATH o en `C:\Program Files\PostgreSQL`.

| Comando              | Qué hace                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run db:reset`   | Borra y recrea la base de `DATABASE_URL`, carga los scripts `001` a `004` y aplica las migraciones.   |
| `npm run db:verify`  | Ejecuta `005_verify.sql`: las 34 pruebas de integridad, permisos y reglas (todas deben decir `PASS`). |
| `npm run db:migrate` | Aplica solo las migraciones nuevas de `db/migrations/` y las anota en `schema_migrations`.            |

La revisión de documentos de los comercios queda fuera de esta entrega, así que la verificación se simula: después de que una cuenta se convierte en vendedora, `npm run dev:approve-store -- correo@del.vendedor` deja su comercio verificado (completa NIT, WhatsApp, ciudad y dirección solo si faltan). Sin eso no puede publicar ofertas.

Para mirar las tablas puedes conectar pgAdmin 4 (o la extensión de PostgreSQL de VS Code) al mismo servidor; solo para consultar.

Cuentas de demostración (datos ficticios): `comprador1@demo.test`, `vendedor1@demo.test`, `admin@demo.test`… todas con la contraseña `Demo#2026`.

## Despliegue

Orden obligatorio en cada despliegue (y después de cada `git pull` que traiga cambios en `db/migrations/`):

1. `npm install`
2. **`npm run db:migrate`**, antes de levantar la API. Si se omite, las consultas que usan columnas o vistas nuevas fallan con 500 (pasó con la migración 013 en `/offers`).
3. Levantar la API con `NODE_ENV=production` (`npm run start -w @hw/api`).

**Variables de producción** (en el `.env` del servidor o en el panel del proveedor):

| Variable                                                               | Valor en producción                                                                           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                             | `production`                                                                                  |
| `DATABASE_URL`                                                         | La base de producción.                                                                        |
| `JWT_SECRET`                                                           | **Obligatoria.** Al menos 32 caracteres aleatorios, distinta de la de desarrollo.             |
| `WEB_URL`                                                              | **Obligatoria.** Dirección pública del sitio, p. ej. `https://mi-sitio.example`.              |
| `CORS_ORIGIN`                                                          | La misma dirección pública del sitio.                                                         |
| `SUPPORT_WHATSAPP_E164`                                                | Número oficial de soporte (`+573XXXXXXXXX`). Sin él el botón "Contactar" queda deshabilitado. |
| `TRUST_PROXY`                                                          | `1` si hay un proxy delante (ver abajo).                                                      |
| `ANALYTICS_SECRET`                                                     | Recomendada: al menos 16 caracteres aleatorios.                                               |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`                     | Correo. Sin ellas los mensajes solo se imprimen en la consola de la API.                      |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Fotos. Sin ellas se guardan en el disco del servidor.                                         |
| `VITE_USE_MOCKS`                                                       | `false` (o sin definir) al construir la web.                                                  |

Después de configurarlas, `npm run check:services -- --send tu@correo.com` comprueba las fotos y el correo.

**Servidor web y API.** El frontend llama siempre a rutas relativas (`/api/v1/...` y `/storage/...`), así que el servidor web debe reenviarlas a la API, como hace el proxy de Vite. Ejemplo con Nginx:

```nginx
root /ruta/a/apps/web/dist;
location /api/     { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; client_max_body_size 6m; }
location /storage/ { proxy_pass http://127.0.0.1:3000; }
location /         { try_files $uri /index.html; }
```

- Con un proxy delante define **`TRUST_PROXY=1`** (el número de proxies). Sin esto todas las personas comparten una IP y se bloquean entre sí en los límites de intentos; sin proxy déjalo sin definir, o cualquiera podría falsificar su IP.
- `WEB_URL` (obligatorio en producción) es la dirección pública del sitio: va en el enlace `{WEB_URL}/restablecer?token=…` del correo.
- El sitio debe servirse con **HTTPS**: en producción la cookie `refresh_token` es `Secure`, `HttpOnly` y `SameSite=Lax`. Eso funciona si web y API comparten sitio (el proxy de arriba). Si quedan en dominios distintos habría que cambiar la cookie a `SameSite=None`, ajustar `CORS_ORIGIN` y enviar las peticiones con credenciales: hoy **no** está preparado para ese caso.
- El frontend se construye con `npm run build -w @hw/web` y queda en `apps/web/dist`. Los datos simulados **solo** se activan con `VITE_USE_MOCKS=true`: comprueba que no esté definida así en el equipo que construye.
- La API es **una sola instancia**: los límites de intentos viven en memoria.

Los comandos `db:reset` y `dev:*` son solo de desarrollo: `db:reset` y `dev:approve-store` se niegan a correr con `NODE_ENV=production` y no existe ninguna ruta HTTP que apruebe comercios.

## Estructura

```
apps/
  api/                 Backend: Node.js + Express (monolito modular de 9 módulos)
  web/                 Frontend: React + Vite + Tailwind
packages/
  compat-engine/       Motor de compatibilidad (JavaScript puro, corre en navegador y servidor)
  contracts/           Códigos de error y esquemas Zod compartidos entre API y web
db/                    Scripts SQL y migraciones de PostgreSQL
docs/                  Planes, contexto y diseño
```

## Documentación

- [`docs/plan-de-desarrollo.md`](docs/plan-de-desarrollo.md): fases, reparto y decisiones.
- [`docs/plan-semana-1.md`](docs/plan-semana-1.md): plan de la primera semana y estrategia de pruebas.
- [`docs/contexto-frontend.md`](docs/contexto-frontend.md): contexto y contrato con el backend para el frontend.
- [`docs/pruebas-backend.md`](docs/pruebas-backend.md): pruebas del backend, hallazgos y límites.

## Atribución de datos

Los datos de componentes provienen de [BuildCores OpenDB](https://github.com/buildcores/buildcores-open-db) (licencia CC BY-NC-SA 4.0). El uso de este proyecto es educativo y no comercial.
