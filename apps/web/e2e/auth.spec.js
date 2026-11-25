import { expect, test } from '@playwright/test';
import { acceptCookies, expectNoA11yViolations } from './helpers.js';

// Flujo 1: registrarse, cerrar sesión y volver a iniciarla. Las cuentas son las simuladas de
// desarrollo (VITE_USE_MOCKS=true); ninguna contraseña real vive en este repositorio.
const NEW_PASSWORD = 'Clave12345';

test('registrarse, cerrar sesión e iniciar sesión de nuevo', async ({ page }) => {
  await page.goto('/registro');
  await acceptCookies(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Crea tu cuenta en PcBuilder' }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel('Nombre y apellido').fill('Laura Gómez');
  await page.getByLabel('Correo electrónico').fill('laura.e2e@ejemplo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirmar contraseña').fill(NEW_PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /Crear cuenta en PcBuilder/ }).click();

  // Con la cuenta creada se entra directo a Inicio, ya con sesión
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: 'Mi cuenta' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Ingresar' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mi cuenta' })).toHaveCount(0);

  // Volver a entrar con la misma cuenta. Se navega con el enlace (sin recargar): los datos
  // simulados viven en la página y una recarga borraría la cuenta recién creada.
  await page.getByRole('link', { name: 'Ingresar' }).first().click();
  await page.getByLabel('Correo electrónico').fill('laura.e2e@ejemplo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill(NEW_PASSWORD);
  await page
    .getByRole('button', { name: /^Ingresar/ })
    .last()
    .click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: 'Mi cuenta' })).toBeVisible();
});

test('una contraseña incorrecta no inicia sesión y avisa', async ({ page }) => {
  await page.goto('/ingresar');
  await acceptCookies(page);
  await page.getByLabel('Correo electrónico').fill('comprador@demo.pcbuilder.co');
  await page.getByLabel('Contraseña', { exact: true }).fill('Incorrecta1');
  await page
    .getByRole('button', { name: /^Ingresar/ })
    .last()
    .click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/ingresar/);
});
