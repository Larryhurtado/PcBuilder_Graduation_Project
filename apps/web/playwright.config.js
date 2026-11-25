import { defineConfig, devices } from '@playwright/test';

// Pruebas de extremo a extremo con Playwright Test. Corren contra el frontend con los datos
// simulados (MSW, VITE_USE_MOCKS=true): no hace falta la API, la base de datos ni contraseñas
// reales, y cada prueba arranca con el estado limpio. El servidor usa su propio puerto (5174) para
// no chocar con el `npm run dev` de quien esté trabajando.
const PORT = 5174;

export default defineConfig({
  testDir: './e2e',
  // Cada prueba abre su propio navegador limpio; el estado simulado vive en la página
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // El service worker de MSW es el que responde en lugar de la API
    serviceWorkers: 'allow',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Un servidor ya abierto podría estar con la API real: siempre se arranca uno propio
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_USE_MOCKS: 'true' },
  },
});
