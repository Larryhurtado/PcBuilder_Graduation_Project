import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';

/** Cuenta de comprador simulada (solo existe con VITE_USE_MOCKS=true). */
export const BUYER = { email: 'comprador@demo.pcbuilder.co', password: 'Demo12345' };
/** Cuenta de vendedor verificado simulada (solo existe con VITE_USE_MOCKS=true). */
export const SELLER = { email: 'vendedor@demo.pcbuilder.co', password: 'Demo12345' };

/** Cierra el aviso de cookies si aparece, para que no tape lo que se prueba. */
export async function acceptCookies(page) {
  const decline = page.getByRole('button', { name: /Solo necesarias|Rechazar/ });
  if (
    await decline
      .first()
      .isVisible({ timeout: 1000 })
      .catch(() => false)
  ) {
    await decline.first().click();
  }
}

/** Inicia sesión por la pantalla de ingreso y espera a llegar a la página de destino. */
export async function signIn(page, { email, password }) {
  await page.goto('/ingresar');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page
    .getByRole('button', { name: /^Ingresar/ })
    .last()
    .click();
  await expect(page).not.toHaveURL(/\/ingresar/);
}

/**
 * Revisión de accesibilidad con axe sobre la página abierta. Falla si hay infracciones de las
 * reglas WCAG 2.1 A y AA o de buenas prácticas.
 */
export async function expectNoA11yViolations(page) {
  // Los iconos son una fuente de ligaduras (el texto "visibility" se dibuja como ojo). Si axe corre
  // antes de que cargue, ve esas palabras como texto visible y marca nombres que no coinciden.
  await page.evaluate(async () => {
    await document.fonts.load('24px "Material Symbols Outlined"');
    await document.fonts.ready;
  });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.nodes.length} elemento(s): ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`,
  );
  expect(summary, 'infracciones de accesibilidad (axe)').toEqual([]);
}
