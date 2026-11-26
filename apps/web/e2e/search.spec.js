import { expect, test } from '@playwright/test';
import { acceptCookies, expectNoA11yViolations } from './helpers.js';

// HU-03: el buscador de la barra superior sugiere piezas mientras se escribe.
const box = (page) => page.getByRole('combobox', { name: /buscar componentes/i });

test('las sugerencias aparecen al escribir, se recorren con el teclado y abren la ficha', async ({
  page,
}) => {
  await page.goto('/');
  await acceptCookies(page);

  await box(page).fill('ryzen');
  const list = page.getByRole('listbox', { name: 'Sugerencias de búsqueda' });
  await expect(list).toBeVisible();
  await expect(list.getByRole('option').first()).toContainText('Ryzen');
  await expect(list.getByRole('option').last()).toContainText('Ver todos los resultados');
  await expectNoA11yViolations(page);

  await box(page).press('ArrowDown');
  await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box(page).press('Enter');
  await expect(page).toHaveURL(/\/producto\//);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ryzen');
});

test('Escape cierra las sugerencias y Enter busca en el catálogo', async ({ page }) => {
  await page.goto('/');
  await acceptCookies(page);
  await box(page).fill('rtx');
  await expect(page.getByRole('listbox')).toBeVisible();
  await box(page).press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await box(page).press('Enter');
  await expect(page).toHaveURL(/\/catalogo\?q=rtx/);
});

test('en el celular el buscador del menú también sugiere y cabe en la pantalla', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await acceptCookies(page);
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await box(page).fill('ryzen');
  const list = page.getByRole('listbox', { name: 'Sugerencias de búsqueda' });
  await expect(list).toBeVisible();
  const frame = await list.boundingBox();
  expect(frame.x).toBeGreaterThanOrEqual(0);
  expect(frame.x + frame.width).toBeLessThanOrEqual(375);
  // Sin desborde horizontal de la página
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expectNoA11yViolations(page);
});
