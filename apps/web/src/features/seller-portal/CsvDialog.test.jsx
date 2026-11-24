import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { offers as dataOffers, stores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';

const [, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;

const mine = dataOffers.filter((offer) => offer.store.id === stores[0].id);
const first = mine[0];
const HEADER =
  'componentId,product,brand,category,condition,priceCop,warrantyMonths,stock,sku,status,description';
const csvFile = (...lines) =>
  new File([[HEADER, ...lines].join('\n')], 'inventario.csv', { type: 'text/csv' });
const row = (offer, extra = {}) =>
  [
    offer.component.id,
    offer.component.displayName,
    offer.component.brand,
    offer.component.category,
    extra.condition ?? offer.condition,
    extra.priceCop ?? 900000,
    12,
    extra.stock ?? '',
    extra.sku ?? '',
    extra.status ?? 'active',
    '',
  ].join(',');

const created = [];
beforeEach(() => {
  created.length = 0;
  URL.createObjectURL = vi.fn((blob) => {
    created.push(blob);
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const open = async (path = '/vendedor/inventario') => {
  signInMock(seller);
  const utils = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Gestión de inventario y ofertas' });
  return { ...utils, user: userEvent.setup() };
};
const dialog = async () => within(await screen.findByRole('dialog', { name: /Carga masiva/ }));
const openDialog = async () => {
  const utils = await open();
  await utils.user.click(screen.getByRole('button', { name: 'Carga masiva (CSV)' }));
  return { ...utils, box: await dialog() };
};
const pick = (box, user, file) => user.upload(box.getByLabelText('Archivo CSV'), file);

describe('Carga masiva: abrir', () => {
  it('el botón de Inventario abre el diálogo con los dos pasos', async () => {
    const { box } = await openDialog();
    expect(box.getByRole('heading', { name: '1. Descargar tu inventario' })).toBeInTheDocument();
    expect(box.getByRole('heading', { name: '2. Subir el archivo editado' })).toBeInTheDocument();
    expect(box.getByText(/necesita su identificador interno/)).toBeInTheDocument();
  });

  it('?carga=csv lo abre al entrar (enlace del dashboard) y al cerrar quita el parámetro', async () => {
    const { user, router } = await open('/vendedor/inventario?carga=csv');
    const box = await dialog();
    expect(box.getByRole('heading', { name: /Carga masiva/ })).toBeInTheDocument();
    await user.click(box.getByRole('button', { name: 'Cerrar carga masiva' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('el dashboard enlaza a la carga masiva', async () => {
    signInMock(seller);
    renderApp('/vendedor');
    const link = await screen.findByRole('link', { name: /Actualizar inventario masivo/ });
    expect(link).toHaveAttribute('href', '/vendedor/inventario?carga=csv');
  });
});

describe('Carga masiva: exportar', () => {
  it('descarga el inventario con BOM, las 11 columnas y una fila por oferta', async () => {
    const { box, user } = await openDialog();
    await user.click(box.getByRole('button', { name: 'Descargar CSV' }));
    await waitFor(() => expect(created).toHaveLength(1));
    const bytes = new Uint8Array(await created[0].arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = await created[0].text();
    expect(text).toContain(HEADER);
    expect(text).toContain(first.component.id);
    expect(text.trim().split(/\r?\n/)).toHaveLength(mine.length + 1);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it('si falla la descarga lo dice', async () => {
    server.use(
      http.get(route('/seller/offers/export.csv'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { box, user } = await openDialog();
    await user.click(box.getByRole('button', { name: 'Descargar CSV' }));
    expect(await box.findByRole('alert')).toBeInTheDocument();
    expect(created).toHaveLength(0);
  });
});

describe('Carga masiva: importar', () => {
  it('revisa el archivo antes de guardar y cuenta nuevas y actualizadas', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first, { priceCop: 910000 })));
    expect(await box.findByRole('status')).toHaveTextContent(
      'inventario.csv está listo: 1 fila. 0 ofertas nuevas, 1 con cambios y 0 sin cambios.',
    );
    expect(box.getByRole('button', { name: 'Importar al inventario' })).toBeEnabled();
  });

  it('al importar actualiza el inventario, avisa y cierra', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first, { priceCop: 910000, stock: 4, sku: 'SKU-9' })));
    await user.click(await box.findByRole('button', { name: 'Importar al inventario' }));
    expect(
      await screen.findByText('Inventario actualizado: 0 nuevas y 1 modificada.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findAllByText(/910\.000/)).not.toHaveLength(0);
  });

  it('un archivo con errores muestra fila, columna y problema, y no deja importar', async () => {
    const { box, user } = await openDialog();
    await pick(
      box,
      user,
      csvFile(row(first), row(mine[1], { condition: 'roto', priceCop: 'caro' })),
    );
    const alert = await box.findByRole('alert');
    expect(alert).toHaveTextContent(/errores?\. No se guardó nada/);
    const table = within(await box.findByRole('table'));
    const lines = table.getAllByRole('row').slice(1);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines[0]).toHaveTextContent('3');
    expect(box.queryByRole('button', { name: 'Importar al inventario' })).not.toBeInTheDocument();
  });

  it('un archivo sin las columnas obligatorias lo dice', async () => {
    const { box, user } = await openDialog();
    await user.upload(
      box.getByLabelText('Archivo CSV'),
      new File(['a,b\n1,2'], 'raro.csv', { type: 'text/csv' }),
    );
    const table = within(await box.findByRole('table'));
    expect(table.getByText('Falta la columna componentId.')).toBeInTheDocument();
  });

  it('acepta punto y coma como separador (Excel en español)', async () => {
    const { box, user } = await openDialog();
    const semicolons = [HEADER, row(first)].map((line) => line.replaceAll(',', ';')).join('\n');
    await pick(box, user, new File([semicolons], 'excel.csv', { type: 'text/csv' }));
    expect(await box.findByRole('status')).toHaveTextContent('1 fila');
  });

  it('rechaza sin llamar a la API un archivo que no es CSV, vacío o de más de 1 MB', async () => {
    let calls = 0;
    server.use(
      http.post(route('/seller/offers/import'), () => {
        calls += 1;
        return undefined;
      }),
    );
    const { box } = await openDialog();
    const input = box.getByLabelText('Archivo CSV');
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'foto.png', { type: 'image/png' })] },
    });
    expect(await box.findByRole('alert')).toHaveTextContent('El archivo debe ser un CSV');
    fireEvent.change(input, {
      target: { files: [new File([''], 'vacio.csv', { type: 'text/csv' })] },
    });
    expect(await box.findByRole('alert')).toHaveTextContent('vacío');
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array(1024 * 1024 + 1)], 'grande.csv', { type: 'text/csv' })],
      },
    });
    expect(await box.findByRole('alert')).toHaveTextContent('más de 1 MB');
    expect(calls).toBe(0);
  });

  it('sin negocio verificado se puede descargar pero no subir', async () => {
    server.use(
      http.get(route('/seller/verification/status'), () =>
        HttpResponse.json({
          status: 'pending_review',
          submittedAt: '2026-11-10T10:00:00.000Z',
          reviewerNote: null,
          deadlineAt: null,
          canReapplyAt: null,
        }),
      ),
    );
    const utils = await open();
    await screen.findByText(/Tu negocio aún no está verificado/);
    await utils.user.click(screen.getByRole('button', { name: 'Carga masiva (CSV)' }));
    const box = await dialog();
    expect(box.getByRole('button', { name: 'Elegir archivo CSV' })).toBeDisabled();
    expect(box.getByText(/Importar exige un negocio verificado/)).toBeInTheDocument();
    expect(box.getByRole('button', { name: 'Descargar CSV' })).toBeEnabled();
  });

  it('si el servidor rechaza al importar muestra el mensaje general', async () => {
    server.use(
      http.post(route('/seller/offers/import'), ({ request }) =>
        new URL(request.url).searchParams.get('dryRun') === 'true'
          ? HttpResponse.json({ dryRun: true, total: 1, created: 0, updated: 1, unchanged: 0 })
          : HttpResponse.json(
              { code: 'RATE_LIMITED', message: 'x', details: null, requestId: 'r' },
              { status: 429 },
            ),
      ),
    );
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first)));
    await user.click(await box.findByRole('button', { name: 'Importar al inventario' }));
    expect(await box.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Carga masiva: errores en español (H-011)', () => {
  const reject = (errors) =>
    server.use(
      http.post(route('/seller/offers/import'), () =>
        HttpResponse.json(
          {
            code: 'VALIDATION_ERROR',
            message: 'x',
            details: { errors },
            requestId: 'r',
          },
          { status: 422 },
        ),
      ),
    );

  it('los textos técnicos en inglés se muestran como lo que se espera en esa columna', async () => {
    reject([
      { line: 2, column: 'priceCop', message: 'Invalid input: expected number, received string' },
      {
        line: 3,
        column: 'status',
        message: 'Invalid option: expected one of "active"|"paused"|"draft"',
      },
    ]);
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first)));
    const table = within(await box.findByRole('table'));
    expect(
      table.getByText('El precio debe ser un número entero mayor que 0, sin puntos ni decimales.'),
    ).toBeInTheDocument();
    expect(
      table.getByText('El estado debe ser active (activa), paused (pausada) o draft (borrador).'),
    ).toBeInTheDocument();
    expect(table.queryByText(/Invalid|expected/)).not.toBeInTheDocument();
    // La fila y la columna se mantienen para que se pueda ubicar el error en Excel
    expect(table.getByText('priceCop')).toBeInTheDocument();
  });

  it('un mensaje que ya viene en español se respeta', async () => {
    reject([{ line: 1, column: 'componentId', message: 'Falta la columna componentId.' }]);
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first)));
    expect(
      await within(await box.findByRole('table')).findByText('Falta la columna componentId.'),
    ).toBeInTheDocument();
  });
});

describe('Carga masiva: nuevas, con cambios y sin cambios', () => {
  // La fila tal como ya está guardada la primera oferta del vendedor de prueba
  const same = (offer) =>
    [
      offer.component.id,
      offer.component.displayName,
      offer.component.brand,
      offer.component.category,
      offer.condition,
      offer.priceCop,
      offer.warrantyMonths,
      '',
      '',
      'active',
      '',
    ].join(',');

  it('separa lo que cambia de lo que ya coincide con el inventario', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(same(first), row(mine[1], { priceCop: 777777 })));
    expect(await box.findByRole('status')).toHaveTextContent(
      'inventario.csv está listo: 2 filas. 0 ofertas nuevas, 1 con cambios y 1 sin cambios.',
    );
    expect(box.getByRole('button', { name: 'Importar al inventario' })).toBeEnabled();
  });

  it('un archivo idéntico al inventario avisa que no trae cambios y no deja importar', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(same(first)));
    expect(await box.findByRole('status')).toHaveTextContent(
      'inventario.csv no trae cambios: su única fila coincide con tu inventario.',
    );
    expect(box.getByRole('button', { name: 'Sin cambios que importar' })).toBeDisabled();
  });

  it('al importar solo avisa de lo que se modificó', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(same(first), row(mine[1], { priceCop: 777777 })));
    await user.click(await box.findByRole('button', { name: 'Importar al inventario' }));
    expect(
      await screen.findByText('Inventario actualizado: 0 nuevas y 1 modificada.'),
    ).toBeInTheDocument();
  });
});

describe('Carga masiva: errores con código y mensaje en español de la API', () => {
  it('muestra el mensaje en español que manda la API, con su fila y columna', async () => {
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first), row(mine[1], { priceCop: -5 })));
    const table = within(await box.findByRole('table'));
    expect(table.getByText('El precio debe ser mayor que 0.')).toBeInTheDocument();
    expect(table.getByText('priceCop')).toBeInTheDocument();
    expect(table.getByText('3')).toBeInTheDocument();
  });

  it('un error sin columna (nulo) se muestra con un guion', async () => {
    server.use(
      http.post(route('/seller/offers/import'), () =>
        HttpResponse.json(
          {
            code: 'VALIDATION_ERROR',
            message: 'x',
            details: {
              errors: [
                {
                  line: 4,
                  column: null,
                  code: 'DUPLICATE_ROW',
                  message: 'Esta fila repite un producto del archivo.',
                },
              ],
            },
            requestId: 'r',
          },
          { status: 422 },
        ),
      ),
    );
    const { box, user } = await openDialog();
    await pick(box, user, csvFile(row(first)));
    const table = within(await box.findByRole('table'));
    expect(table.getByText('Esta fila repite un producto del archivo.')).toBeInTheDocument();
    expect(table.getByText('—')).toBeInTheDocument();
  });
});
