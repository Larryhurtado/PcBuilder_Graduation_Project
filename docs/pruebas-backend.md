# Pruebas del backend

Complementan las pruebas de interfaz: llaman a la API directamente, que es donde se ven los problemas de permisos, validación y concurrencia.

## Cómo correrlas

| Comando | Qué cubre |
| --- | --- |
| `npm test` | Pruebas unitarias (sin base de datos). |
| `npm run test:int` | Pruebas contra la base de `DATABASE_URL`; incluyen las de seguridad. Crean cuentas de prueba `@demo.test` y las borran al terminar. |
| `npm run db:verify` | Integridad, permisos y reglas de la base. |
| `npm run test:perf` | Rendimiento sobre una base desechable cuyo nombre termina en `_perf`. |

## Matriz de permisos (`security-permissions.int.test.js`)

| Rutas | Sin sesión, token falso o vencido | Comprador | Vendedor | Vendedor de otra tienda | Admin |
| --- | --- | --- | --- | --- | --- |
| `/seller/*` (tienda, ofertas, CSV, fotos, métricas, notificaciones) | 401 | 403 | Permitido | 404 sobre lo ajeno | 403 |
| `/catalog/brands`, `/catalog/models` | 401 | 403 | Permitido | Permitido | Permitido |
| `/seller/convert` | 401 | Permitido | 403 o 409 | 403 o 409 | 403 o 409 |
| `/me`, `/me/builds`, `/me/wishlist`, clonar armado | 401 | Solo lo propio (404 sobre lo ajeno) | Solo lo propio | Solo lo propio | Solo lo propio |
| Catálogo, ofertas, tiendas, armados por enlace, eventos | Público | Público | Público | Público | Público |

También se comprueba que las respuestas públicas no exponen razón social, NIT, correo del dueño ni claves, y que al cerrar sesión o eliminar la cuenta las credenciales dejan de servir.

## Otras pruebas

- **Entradas (`security-inputs.int.test.js`):** decimales y negativos en precios, existencias y garantía (también por CSV), tipos equivocados, textos enormes, campos extra, carácter nulo, parámetros de URL hostiles, cabeceras, CORS y subida de imágenes.
- **Concurrencia (`security-concurrency.int.test.js`):** registro, oferta, CSV, conversión a vendedor, favoritos, enlace de recuperación y token de refresco usados a la vez.
- **Despliegue (`deploy.test.js`):** variables obligatorias, `TRUST_PROXY` y errores 500 sin detalles internos.

## Hallazgos corregidos

1. Un token de acceso seguía sirviendo hasta 15 minutos después de eliminar la cuenta (permitía incluso crear una tienda). Ahora cada petición con sesión comprueba que la cuenta siga activa.
2. Un carácter nulo en cualquier texto respondía 500. Ahora responde 422.
3. Ordenar el catálogo por precio calculaba las fotos de todas las ofertas antes de cortar la página. Con 28.000 ofertas pasó de unos 1.460 ms a unos 200 ms (mediana, 20 peticiones simultáneas).
4. Detrás de un proxy todas las personas habrían compartido la IP en los límites de intentos (`TRUST_PROXY`).
5. `db:reset` podía ejecutarse con `NODE_ENV=production`.

## Límites conocidos

- El cambio de existencias reemplaza el valor: si dos llegan a la vez gana el último. Falta el ajuste atómico (sumar o restar).
- Dos refrescos simultáneos con la misma cookie (por ejemplo dos pestañas) se tratan como reutilización y cierran la sesión.
- De las imágenes se comprueban el tipo, el tamaño y la firma inicial del archivo, no el contenido completo.
- Los límites de intentos viven en memoria: sirven para una sola instancia de la API.
- No se hizo un escaneo con OWASP ZAP ni pruebas de carga prolongadas.
