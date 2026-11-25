import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { acceptCookies, expectNoA11yViolations, SELLER, signIn } from './helpers.js';

// Flujos 3 y 4: el vendedor publica una oferta, la edita, cambia sus existencias y la elimina, y
// exporta e importa su inventario en CSV. Con los datos simulados el vendedor es el de
// "TecnoPasarela Cali" (verificado). Se navega con los enlaces: una recarga borraría los cambios.
const PRODUCT = 'AMD Ryzen 5 7600';

/** La fila del inventario que contiene ese texto (varias ofertas pueden compartir el producto). */
const row = (page, text) =>
  page
    .getByRole('region', { name: 'Ofertas' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('switch') })
    .filter({ hasText: text });

async function openInventory(page) {
  await signIn(page, SELLER);
  await acceptCookies(page);
  await page.getByRole('link', { name: 'Inventario' }).first().click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Gestión de inventario y ofertas' }),
  ).toBeVisible();
}

test('publicar una oferta, editarla, cambiar sus existencias y eliminarla', async ({ page }) => {
  await openInventory(page);
  await expectNoA11yViolations(page);

  // El Ryzen 5 7600 nuevo ya está publicado: se publica el mismo producto como usado
  await page.getByRole('link', { name: 'Publicar producto' }).first().click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Publicar nueva oferta' }),
  ).toBeVisible();
  await page.getByLabel('Categoría').selectOption('cpu');
  await page.getByLabel('Marca').selectOption('AMD');
  await page.getByLabel('Modelo').selectOption({ label: PRODUCT });
  await page.getByRole('button', { name: 'Confirmar componente y continuar' }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Condiciones comerciales' }),
  ).toBeVisible();
  await page.getByRole('radio', { name: /Usado/ }).check();
  // Un decimal escrito de más no se guarda como otro precio
  const price = page.getByLabel('Precio de venta al público (COP)');
  await price.fill('10.5');
  await page.getByRole('button', { name: 'Continuar a galería de fotos' }).click();
  await expect(page.getByText(/Escribe solo números enteros/)).toBeVisible();
  await price.fill('');
  await price.pressSequentially('1100000');
  await expect(price).toHaveValue('1.100.000');
  await page.getByRole('button', { name: 'Continuar a galería de fotos' }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Fotografías reales del producto' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Revisar resumen y publicar' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Confirmación de publicación' }),
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Publicar oferta ahora' }).click();

  // La oferta aparece en el inventario con un aviso
  await expect(page).toHaveURL(/\/vendedor\/inventario/);
  await expect(page.getByText(`${PRODUCT} se publicó en tu inventario.`)).toBeVisible();
  const used = row(page, 'Usado').filter({ hasText: PRODUCT });
  await expect(used).toBeVisible();
  await expect(used.getByText('1.100.000')).toBeVisible();

  // Editar el precio en la misma fila
  await used.getByRole('button', { name: `Editar el precio de ${PRODUCT}` }).click();
  const newPrice = used.getByLabel(`Nuevo precio de ${PRODUCT}`);
  await newPrice.fill('1.050.000');
  await newPrice.press('Enter');
  await expect(page.getByText('1.050.000').first()).toBeVisible();
  await expect(used.getByText('1.050.000')).toBeVisible();

  // Existencias: se pasa a controlarlas y se guarda un número
  await used.getByRole('button', { name: /^Sin control de existencias de/ }).click();
  const stock = page.getByRole('dialog', { name: new RegExp(`Existencias de ${PRODUCT}`) });
  await stock.getByRole('textbox').fill('7');
  await stock.getByRole('button', { name: 'Activar control' }).click();
  await expect(used.getByRole('button', { name: /^7 en existencias de/ })).toBeVisible();

  // Eliminar la oferta publicada (confirmando)
  await used.getByRole('button', { name: `Eliminar ${PRODUCT}` }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm.getByText(/no se puede deshacer/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Eliminar oferta' }).click();
  await expect(page.getByText(`${PRODUCT} se eliminó de tu inventario.`)).toBeVisible();
  await expect(row(page, 'Usado').filter({ hasText: PRODUCT })).toHaveCount(0);
});

test('exportar el inventario en CSV e importarlo con un cambio de precio', async ({ page }) => {
  await openInventory(page);
  await page.getByRole('button', { name: 'Carga masiva (CSV)' }).click();
  const box = page.getByRole('dialog', { name: /Carga masiva/ });
  await expect(box.getByRole('heading', { name: '1. Descargar tu inventario' })).toBeVisible();
  await expectNoA11yViolations(page);

  // Descargar: el archivo trae los identificadores internos y una fila por oferta
  const download = page.waitForEvent('download');
  await box.getByRole('button', { name: 'Descargar CSV' }).click();
  const file = await download;
  const csv = await readFile(await file.path(), 'utf8');
  const [header, ...lines] = csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);
  expect(header).toMatch(/^componentId,/);
  expect(lines.length).toBeGreaterThan(0);

  // Subir el mismo archivo sin cambios: el diálogo lo dice y no deja importar
  await box.getByLabel('Archivo CSV').setInputFiles({
    name: 'inventario.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });
  await expect(box.getByRole('status')).toContainText('no trae cambios');
  await expect(box.getByRole('button', { name: 'Sin cambios que importar' })).toBeDisabled();

  // Cambiar el precio de la primera oferta e importar
  const columns = header.split(',');
  const priceAt = columns.indexOf('priceCop');
  const edited = lines.map((line, index) => {
    if (index !== 0) return line;
    const cells = line.split(',');
    cells[priceAt] = '910000';
    return cells.join(',');
  });
  await box.getByLabel('Archivo CSV').setInputFiles({
    name: 'inventario-editado.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([header, ...edited].join('\n')),
  });
  await expect(box.getByRole('status')).toContainText('1 con cambios');
  await box.getByRole('button', { name: 'Importar al inventario' }).click();
  await expect(page.getByText(/Inventario actualizado: 0 nuevas y 1 modificada\./)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('910.000').first()).toBeVisible();
});

test('un CSV con errores se rechaza con la fila y la columna', async ({ page }) => {
  await openInventory(page);
  await page.getByRole('button', { name: 'Carga masiva (CSV)' }).click();
  const box = page.getByRole('dialog', { name: /Carga masiva/ });
  await box.getByLabel('Archivo CSV').setInputFiles({
    name: 'malo.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'componentId,product,brand,category,condition,priceCop,warrantyMonths,stock,sku,status,description\n' +
        '00000000-0000-4000-8000-000000000000,X,Y,cpu,new,-5,12,,,foo,\n',
    ),
  });
  await expect(box.getByRole('alert').first()).toBeVisible();
  // Cada problema dice la fila, la columna y qué corregir; mientras haya errores no se importa
  await expect(box.getByRole('table', { name: 'Errores del archivo, por fila' })).toContainText(
    'El precio debe ser mayor que 0.',
  );
  await expect(box.getByRole('button', { name: 'Importar al inventario' })).toHaveCount(0);
});
