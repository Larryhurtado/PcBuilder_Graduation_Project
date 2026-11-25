import { expect, test } from '@playwright/test';
import { acceptCookies, BUYER, expectNoA11yViolations, signIn } from './helpers.js';

// Flujo 2: armar un PC compatible, guardarlo en la cuenta y cotizarlo con las tiendas.
// Se navega con los enlaces (sin recargar) porque los datos simulados viven en la página.
const PARTS = [
  { slot: 'Procesador', name: 'AMD Ryzen 7 7800X3D' },
  { slot: 'Placa base', name: 'B650 GAMING PLUS' },
  { slot: 'Memoria RAM', name: 'Trident Z5' },
];

async function addPart(page, { slot, name }) {
  const card = page.getByRole('article', { name: new RegExp(slot, 'i') });
  await card.getByRole('button', { name: /Elegir componente/ }).click();
  const picker = page.getByRole('dialog', { name: /^Elegir / });
  await picker
    .getByRole('button', { name: new RegExp(`^Agregar .*${name}`) })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('article', { name: new RegExp(`${slot}[^:]*: .*${name}`, 'i') }),
  ).toBeVisible();
}

test('armar un PC compatible, guardarlo y cotizarlo', async ({ page }) => {
  await signIn(page, BUYER);
  await acceptCookies(page);
  await page.getByRole('link', { name: 'Asistente' }).first().click();
  await expect(page).toHaveURL(/\/armador/);

  // Sin piezas no se puede guardar ni descargar la cotización
  await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled();

  for (const part of PARTS) await addPart(page, part);
  await expect(page.getByText('3 de 8 configuradas')).toBeVisible();
  // Las tres piezas son compatibles entre sí: ninguna alerta de compatibilidad
  await expect(page.getByText(/Incompatible/)).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Cada pieza se cotiza por WhatsApp con la tienda elegida
  const whatsapp = page.getByRole('link', { name: /por WhatsApp/ }).first();
  await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+\?text=/);

  // Guardar el armado en la cuenta
  await page.getByRole('button', { name: 'Guardar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nombre del armado').fill('Armado e2e');
  await dialog
    .getByRole('button', { name: /^Guardar/ })
    .last()
    .click();
  await expect(page.getByText('Armado guardado')).toBeVisible();
  await expect(page.getByText(/«Armado e2e» quedó guardado/)).toBeVisible();
  await page
    .getByRole('button', { name: /Cerrar|Listo|Entendido/ })
    .first()
    .click();

  // La cotización formal lista las piezas, los comercios y el total
  await page.getByRole('button', { name: 'Vista cotización formal' }).click();
  const quote = page.getByRole('dialog', { name: /Previsualización de cotización/ });
  await expect(
    quote.getByText(/Total estimado de componentes/i).locator('visible=true'),
  ).toBeVisible();
  for (const { name } of PARTS)
    await expect(quote.getByText(new RegExp(name)).first()).toBeVisible();
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // El armado quedó en "Mis armados"
  await page.getByRole('button', { name: 'Mi cuenta' }).click();
  await page.getByRole('link', { name: /Mis armados/ }).click();
  await expect(page.getByRole('heading', { name: /Armado e2e/ })).toBeVisible();
});

test('el selector oculta las piezas incompatibles con el armado', async ({ page }) => {
  await page.goto('/armador');
  await acceptCookies(page);
  // Un procesador AM4 deja fuera las placas de otro socket (por ejemplo la AM5 MSI PRO B650M-P)
  await addPart(page, { slot: 'Procesador', name: 'Ryzen 5 5600' });
  await page
    .getByRole('article', { name: /placa base/i })
    .getByRole('button', { name: /Elegir componente/ })
    .click();
  const picker = page.getByRole('dialog', { name: /^Elegir / });
  await expect(
    picker.getByText('Solo se muestran piezas compatibles con tu armado.'),
  ).toBeVisible();
  await expect(picker.getByRole('listitem').filter({ hasText: 'Socket AM4' })).toBeVisible();
  await expect(picker.getByRole('button', { name: /MSI PRO B650M-P/ })).toHaveCount(0);
  await expect(picker.getByRole('button', { name: /^Agregar / }).first()).toBeVisible();
});
