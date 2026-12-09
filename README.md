# PcBuilder: agregador y validador de hardware

Plataforma web que valida la compatibilidad entre los componentes de un computador y reúne las ofertas de tiendas locales colombianas, con contacto directo con el vendedor por WhatsApp.

- **Compradores:** arman su PC con validación de compatibilidad en tiempo real, comparan precios entre tiendas y comparten o exportan su armado.
- **Vendedores:** publican sus ofertas a partir de una base maestra de componentes, administran su inventario y consultan las métricas de su tienda.

Es un trabajo de grado de Ingeniería de Sistemas de la Institución Universitaria Antonio José Camacho (UNIAJC, Cali).

## Tecnologías

| Parte             | Tecnologías                                                           |
| ----------------- | --------------------------------------------------------------------- |
| Frontend          | React, Vite, Tailwind CSS, React Router, TanStack Query, Zustand      |
| Backend           | Node.js, Express, JWT                                                 |
| Base de datos     | PostgreSQL                                                            |
| Código compartido | Motor de compatibilidad en JavaScript y validación con Zod            |
| Pruebas y calidad | Vitest, Testing Library, Supertest, Playwright, axe, ESLint, Prettier |

## Integrantes

- **Larry Hurtado Hurtado:** frontend.
- **Erick Andrés Guapacha Bejarano:** backend, base de datos y motor de compatibilidad.

## Cómo ejecutarlo

Necesitas Git, **Node.js 22 o superior** y **PostgreSQL 15 o superior**.

1. Clona el repositorio e instala las dependencias:

   ```bash
   git clone https://github.com/Larryhurtado/PcBuilder_Graduation_Project.git
   cd PcBuilder_Graduation_Project
   npm install
   ```

2. Crea un archivo `.env` en la raíz con la conexión a tu PostgreSQL, cambiando `TU_CLAVE`:

   ```
   DATABASE_URL=postgres://postgres:TU_CLAVE@localhost:5432/hardware_validator
   ```

3. Crea la base de datos con los datos de demostración:

   ```bash
   npm run db:reset
   ```

4. Arranca la API:

   ```bash
   npm run dev:api
   ```

5. En otra terminal, arranca la web:

   ```bash
   npm run dev:web
   ```

6. Abre <http://localhost:5173>. Las cuentas de demostración (`comprador1@demo.test`, `vendedor1@demo.test`, `admin@demo.test`) usan la contraseña `Demo#2026`.

Las pruebas se ejecutan con `npm test`. Las variables de entorno, los servicios opcionales y el despliegue están en [`docs/configuracion.md`](docs/configuracion.md).

## Atribución de datos

Los datos de componentes provienen de [BuildCores OpenDB](https://github.com/buildcores/buildcores-open-db) (licencia CC BY-NC-SA 4.0). El uso de este proyecto es educativo y no comercial.
