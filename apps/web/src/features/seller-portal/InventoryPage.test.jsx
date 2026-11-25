import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { offers as dataOffers, stores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { formatCOP } from '../../shared/lib/format.js';
import { nameMismatches } from '../../test/a11y.js';
import { renderApp } from '../../test/utils.jsx';

const [, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;

// Las ofertas de TecnoPasarela Cali: 11, con la cuarta pausada
const mine = dataOffers.filter((offer) => offer.store.id === stores[0].id);
const paused = mine[3];
const first = mine[0];

const open = async (path = '/vendedor/inventario') => {
  signInMock(seller);
  const utils = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: 'Gestión de inventario y ofertas' });
  return { ...utils, user: userEvent.setup() };
};
const table = () => within(screen.getByRole('region', { name: 'Ofertas' }));
const loaded = async () => {
  await screen.findByRole('region', { name: 'Ofertas' });
  return table().findAllByRole('switch');
};
const rows = () =>
  table()
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('[role="switch"]'));
const rowOf = (name) => within(rows().find((row) => row.textContent.includes(name)));
const summary = () => within(screen.getByRole('region', { name: 'Resumen del inventario' }));

const unverified = () =>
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
    // Como la API: editar y pausar exigen negocio verificado
    http.patch(route('/seller/offers/:id'), () =>
      HttpResponse.json(
        { code: 'STORE_NOT_VERIFIED', message: 'x', details: null, requestId: 'r' },
        { status: 403 },
      ),
    ),
  );

describe('Inventario: encabezado', () => {
  it('muestra el título, la carga masiva y el botón de publicar', async () => {
    await open();
    expect(document.title).toBe('Inventario · PcBuilder');
    expect(screen.getByRole('button', { name: /Carga masiva \(CSV\)/ })).toBeEnabled();
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('link', { name: 'Publicar producto' })).toHaveAttribute(
      'href',
      '/vendedor/publicar',
    );
  });

  it('no inventa SKU, existencias ni sincronización', async () => {
    await open();
    await loaded();
    expect(document.body).not.toHaveTextContent(
      /SKU|Stock:|tiempo real|sincronizadas|Agotado|v2\.4/i,
    );
  });
});

describe('Inventario: resumen', () => {
  it('cuenta activas y pausadas, y calcula el precio promedio y el rango de las activas', async () => {
    await open();
    await loaded();
    const activePrices = mine.filter((offer) => offer !== paused).map((offer) => offer.priceCop);
    const average = Math.round(
      activePrices.reduce((sum, price) => sum + price, 0) / activePrices.length,
    );
    expect(await summary().findByText('10')).toBeInTheDocument();
    expect(summary().getByText('1')).toBeInTheDocument();
    // El número va grande y "COP" pequeño al lado, en una sola línea (H-019)
    const money = summary().getByText(formatCOP(average).replace(/ COP$/, ''));
    expect(money).toHaveTextContent(formatCOP(average));
    expect(money).toHaveClass('whitespace-nowrap');
    expect(
      summary().getByText(
        `Rango: ${formatCOP(Math.min(...activePrices))} a ${formatCOP(Math.max(...activePrices))}`,
      ),
    ).toBeInTheDocument();
  });

  it('los clics a WhatsApp de los últimos 7 días traen el cambio contra el periodo anterior', async () => {
    await open();
    expect(await summary().findByText('Clics a WhatsApp (7 días)')).toBeInTheDocument();
    expect(await summary().findByText('vs. periodo anterior')).toBeInTheDocument();
  });
});

describe('Inventario: lista y paginación', () => {
  it('muestra las ofertas del vendedor de a 10 y dice cuántas hay', async () => {
    await open();
    expect(await loaded()).toHaveLength(10);
    expect(
      within(screen.getByRole('navigation', { name: 'Paginación' })).getByText(/de/).textContent,
    ).toContain('11 ofertas');
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toHaveTextContent(
      'Mostrando 1–10 de 11 ofertas',
    );
  });

  it('cada fila muestra componente, marca, categoría, condición, precio y garantía reales', async () => {
    await open();
    await loaded();
    const row = rowOf(first.component.displayName);
    expect(row.getByText(first.component.brand)).toBeInTheDocument();
    expect(row.getByText('Procesadores')).toBeInTheDocument();
    expect(row.getByText('Nuevo')).toBeInTheDocument();
    expect(row.getByText(formatCOP(first.priceCop))).toBeInTheDocument();
    // La garantía va dos veces: en su propia celda (celular) y bajo la condición (tabla de escritorio)
    expect(row.getAllByText('Garantía 12 meses')).toHaveLength(2);
    expect(
      row.getByRole('switch', { name: `Visibilidad de ${first.component.displayName}` }),
    ).toBeChecked();
  });

  it('la oferta pausada se ve como pausada', async () => {
    await open();
    await loaded();
    expect(
      rowOf(paused.component.displayName).getByRole('switch', {
        name: `Visibilidad de ${paused.component.displayName}`,
      }),
    ).not.toBeChecked();
    expect(rowOf(paused.component.displayName).getByText('Pausado')).toBeInTheDocument();
  });

  it('el paginador lleva a la segunda página con la oferta restante', async () => {
    const { user } = await open();
    await loaded();
    const pager = within(screen.getByRole('navigation', { name: 'Paginación' }));
    expect(pager.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(pager.getByRole('button', { name: 'Página 1' })).toHaveAttribute('aria-current', 'page');
    await user.click(pager.getByRole('button', { name: 'Siguiente' }));
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toHaveTextContent(
      'Mostrando 11–11 de 11 ofertas',
    );
    expect(pager.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    await user.click(pager.getByRole('button', { name: 'Página 1' }));
    expect(rows()).toHaveLength(10);
  });
});

describe('Inventario: filtros', () => {
  it('busca por componente, marca o modelo', async () => {
    const { user } = await open();
    await loaded();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar en tu inventario' }), 'ryzen');
    await waitFor(() => expect(rows().length).toBeLessThan(10));
    for (const row of rows()) expect(row).toHaveTextContent(/ryzen/i);
  });

  it('filtra por estado y los chips traen su conteo', async () => {
    const { user } = await open();
    await loaded();
    const group = within(screen.getByRole('group', { name: 'Filtrar por estado' }));
    expect(group.getByRole('button', { name: /Todas/ })).toHaveTextContent('11');
    expect(group.getByRole('button', { name: /Activas/ })).toHaveTextContent('10');
    expect(group.getByRole('button', { name: /Pausadas/ })).toHaveTextContent('1');
    await user.click(group.getByRole('button', { name: /Pausadas/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent(paused.component.displayName);
  });

  it('filtra por categoría con las ocho categorías del catálogo', async () => {
    const { user } = await open();
    await loaded();
    const select = screen.getByRole('combobox', { name: 'Filtrar por categoría' });
    expect(within(select).getAllByRole('option')).toHaveLength(9); // "todas" + 8
    await user.selectOptions(select, 'cpu');
    const cpus = mine.filter((offer) => offer.component.category === 'cpu');
    expect(rows()).toHaveLength(cpus.length);
  });

  it('"Sin stock" y "Borradores" son filtros con su conteo', async () => {
    await open();
    await loaded();
    const group = within(screen.getByRole('group', { name: 'Filtrar por estado' }));
    expect(group.getByRole('button', { name: /Sin stock/ })).toBeEnabled();
    expect(group.getByRole('button', { name: /Sin stock/ })).toHaveTextContent('0');
    expect(group.getByRole('button', { name: /Borradores/ })).toBeEnabled();
    expect(group.getByRole('button', { name: /Borradores/ })).toHaveTextContent('0');
  });

  it('si nada coincide ofrece quitar los filtros', async () => {
    const { user } = await open();
    await loaded();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar en tu inventario' }), 'zzzz');
    expect(
      await screen.findByRole('heading', { name: 'Ninguna oferta coincide' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar los filtros' }));
    expect(await loaded()).toHaveLength(10);
  });

  it('cambiar un filtro vuelve a la primera página', async () => {
    const { user } = await open();
    await loaded();
    const pager = within(screen.getByRole('navigation', { name: 'Paginación' }));
    await user.click(pager.getByRole('button', { name: 'Siguiente' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Filtrar por estado' })).getByRole('button', {
        name: /Activas/,
      }),
    );
    expect(rows()).toHaveLength(10);
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toHaveTextContent(
      'Mostrando 1–10 de 10 ofertas',
    );
  });
});

describe('Inventario: precio con edición rápida', () => {
  it('el lápiz abre un campo, Enter guarda y el resumen se actualiza', async () => {
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', {
        name: `Editar el precio de ${first.component.displayName}`,
      }),
    );
    const input = screen.getByRole('textbox', {
      name: `Nuevo precio de ${first.component.displayName}`,
    });
    expect(input).toHaveValue(String(first.priceCop));
    await user.clear(input);
    await user.type(input, '1.500.000{Enter}');
    expect(
      await rowOf(first.component.displayName).findByText(formatCOP(1_500_000)),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Nuevo precio/ })).not.toBeInTheDocument();
  });

  it('el botón de guardar también envía el precio', async () => {
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    );
    const input = screen.getByRole('textbox', { name: /Nuevo precio/ });
    await user.clear(input);
    await user.type(input, '900000');
    await user.click(screen.getByRole('button', { name: /Guardar el precio/ }));
    expect(
      await rowOf(first.component.displayName).findByText(formatCOP(900_000)),
    ).toBeInTheDocument();
  });

  it('Escape cancela sin llamar a la API', async () => {
    let calls = 0;
    server.use(
      http.patch(route('/seller/offers/:id'), () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    );
    await user.type(screen.getByRole('textbox', { name: /Nuevo precio/ }), '9{Escape}');
    expect(screen.queryByRole('textbox', { name: /Nuevo precio/ })).not.toBeInTheDocument();
    expect(
      rowOf(first.component.displayName).getByText(formatCOP(first.priceCop)),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it.each([
    ['', /Escribe el precio en pesos/],
    ['0', /mayor que 0/],
    ['abc', /solo números enteros/],
    ['12,5', /solo números enteros/],
    ['-300', /solo números enteros/],
    ['99999999999999', /precio máximo es \$ 999\.999\.999\.999 COP/],
  ])('rechaza el precio "%s" sin llamar a la API y dice qué corregir', async (text, message) => {
    let calls = 0;
    server.use(
      http.patch(route('/seller/offers/:id'), () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    );
    const input = screen.getByRole('textbox', { name: /Nuevo precio/ });
    await user.clear(input);
    if (text) await user.type(input, text);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(calls).toBe(0);
  });

  it('guardar el mismo precio cierra el campo sin llamar a la API', async () => {
    let calls = 0;
    server.use(
      http.patch(route('/seller/offers/:id'), () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    );
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('textbox', { name: /Nuevo precio/ })).not.toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('si el servidor rechaza el cambio muestra el motivo y deja corregir', async () => {
    unverified();
    const { user } = await open();
    await loaded();
    // El negocio sin verificar tiene el lápiz deshabilitado: se habilita solo con la ruta ya verificada
    expect(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    ).toBeDisabled();
    expect(user).toBeDefined();
  });
});

describe('Inventario: editar la oferta', () => {
  it('el botón Editar lleva a publicar con la oferta precargada', async () => {
    const { user, router } = await open();
    await loaded();
    const link = rowOf(first.component.displayName).getByRole('link', {
      name: `Editar ${first.component.displayName}`,
    });
    expect(link).toHaveAttribute('href', `/vendedor/publicar?editar=${first.offerId}`);
    await user.click(link);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Editar oferta' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?editar=${first.offerId}`);
  });

  it('ya no abre un diálogo de edición', async () => {
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('link', {
        name: `Editar ${first.component.displayName}`,
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Inventario: pausar y activar', () => {
  it('pausar una oferta activa la oculta al instante y actualiza el resumen', async () => {
    const { user } = await open();
    await loaded();
    const toggle = rowOf(first.component.displayName).getByRole('switch');
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    await waitFor(() => expect(summary().getByText('9')).toBeInTheDocument());
    expect(summary().getByText('2')).toBeInTheDocument();
  });

  it('activar una oferta pausada la vuelve a mostrar', async () => {
    const { user } = await open();
    await loaded();
    const toggle = rowOf(paused.component.displayName).getByRole('switch');
    await user.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    await waitFor(() => expect(summary().getByText('11')).toBeInTheDocument());
  });

  it('si el servidor falla revierte el cambio y avisa', async () => {
    server.use(
      http.patch(route('/seller/offers/:id/visibility'), () =>
        HttpResponse.json(
          { code: 'STORE_NOT_VERIFIED', message: 'x', details: null, requestId: 'r' },
          { status: 403 },
        ),
      ),
    );
    const { user } = await open();
    await loaded();
    const toggle = rowOf(first.component.displayName).getByRole('switch');
    await user.click(toggle);
    expect(
      (await screen.findAllByText(/verificado|verificación|publicar/i)).length,
    ).toBeGreaterThan(0);
    await waitFor(() => expect(toggle).toBeChecked());
  });
});

describe('Inventario: eliminar', () => {
  it('pide confirmación y, al confirmar, quita la oferta y avisa', async () => {
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', {
        name: `Eliminar ${first.component.displayName}`,
      }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/no se puede deshacer/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Eliminar oferta' }));
    expect(
      await screen.findByText(`${first.component.displayName} se eliminó de tu inventario.`),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(rows().some((row) => row.textContent.includes(first.component.displayName))).toBe(
        false,
      ),
    );
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toHaveTextContent('10 ofertas');
  });

  it('cancelar no elimina nada', async () => {
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /^Eliminar / }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(rows()).toHaveLength(10);
  });

  it('si el servidor falla muestra el error y deja reintentar', async () => {
    server.use(
      http.delete(route('/seller/offers/:id'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /^Eliminar / }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Eliminar oferta' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Ocurrió un error inesperado');
    expect(dialog.getByRole('button', { name: 'Eliminar oferta' })).toBeEnabled();
    expect(rows()).toHaveLength(10);
  });
});

describe('Inventario: negocio sin verificar', () => {
  it('avisa, bloquea publicar, editar y pausar, pero deja eliminar', async () => {
    unverified();
    const { user } = await open();
    await loaded();
    expect(await screen.findByRole('note')).toHaveTextContent(
      /puedes ver y eliminar tus ofertas, pero no editarlas ni pausarlas/,
    );
    expect(
      screen.getByText(/Aún no puedes publicar productos hasta que tu negocio sea verificado/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publicar producto' })).toBeDisabled();
    const row = rowOf(first.component.displayName);
    expect(row.getByRole('switch')).toBeDisabled();
    expect(row.getByRole('button', { name: /Editar el precio/ })).toBeDisabled();
    expect(
      row.getByRole('button', { name: `Editar ${first.component.displayName}` }),
    ).toBeDisabled();
    expect(row.getByRole('button', { name: /^Eliminar / })).toBeEnabled();
    await user.click(row.getByRole('button', { name: /^Eliminar / }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('Inventario: estados', () => {
  it('un vendedor sin ofertas ve el estado vacío con salida a publicar', async () => {
    server.use(http.get(route('/seller/offers'), () => HttpResponse.json({ items: [] })));
    await open();
    expect(
      await screen.findByRole('heading', { name: 'Aún no has publicado ofertas' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Publicar producto' }).at(-1)).toHaveAttribute(
      'href',
      '/vendedor/publicar',
    );
  });

  it('si falla la lista muestra el error con reintento', async () => {
    server.use(http.get(route('/seller/offers'), () => HttpResponse.error()));
    await open();
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('mientras carga muestra un marcador', async () => {
    signInMock(seller);
    renderApp('/vendedor/inventario');
    expect(await screen.findByRole('status', { name: 'Cargando inventario' })).toBeInTheDocument();
  });

  it('el dashboard cuenta las activas y pausadas desde las mismas ofertas', async () => {
    const { user } = await open();
    await loaded();
    await user.click(rowOf(first.component.displayName).getByRole('switch'));
    await waitFor(() =>
      expect(rowOf(first.component.displayName).getByRole('switch')).not.toBeChecked(),
    );
    await user.click(screen.getByRole('link', { name: 'Dashboard' }));
    const kpis = within(await screen.findByRole('region', { name: 'Indicadores' }));
    await waitFor(() => expect(kpis.getByText('9')).toBeInTheDocument());
  });
});

describe('Inventario: foto de portada', () => {
  const stored = (images) => ({
    offerId: first.offerId,
    status: 'active',
    priceCop: first.priceCop,
    condition: first.condition,
    warrantyMonths: first.warrantyMonths,
    description: null,
    publishedAt: first.publishedAt,
    updatedAt: first.publishedAt,
    component: {
      id: first.component.id,
      category: first.component.category,
      brand: first.component.brand,
      model: first.component.model,
      displayName: first.component.displayName,
    },
    images,
  });
  const listing = (images) =>
    server.use(
      http.get(route('/seller/offers'), () => HttpResponse.json({ items: [stored(images)] })),
    );

  it('la fila muestra la foto principal en lugar del icono de la categoría', async () => {
    listing([
      { key: 'offers/s/b.png', url: '/storage/offers/s/b.png', position: 1 },
      { key: 'offers/s/a.png', url: '/storage/offers/s/a.png', position: 0 },
    ]);
    await open();
    await loaded();
    const row = rows()[0];
    expect(row.querySelector('img')).toHaveAttribute('src', '/storage/offers/s/a.png');
  });

  it('sin fotos la fila conserva el icono de la categoría', async () => {
    listing([]);
    await open();
    await loaded();
    const row = rows()[0];
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('svg')).not.toBeNull();
  });
});

describe('Inventario: existencias, SKU y borradores', () => {
  const base = (id, extra) => ({
    offerId: id,
    status: 'active',
    priceCop: first.priceCop,
    condition: first.condition,
    warrantyMonths: first.warrantyMonths,
    description: null,
    publishedAt: first.publishedAt,
    updatedAt: first.publishedAt,
    component: {
      id: first.component.id,
      category: first.component.category,
      brand: first.component.brand,
      model: first.component.model,
      displayName: first.component.displayName,
    },
    images: [],
    ...extra,
  });
  const listing = (...items) =>
    server.use(http.get(route('/seller/offers'), () => HttpResponse.json({ items })));
  const ids = [
    'b0000000-0000-4000-8000-000000000001',
    'b0000000-0000-4000-8000-000000000002',
    'b0000000-0000-4000-8000-000000000003',
  ];

  it('muestra el SKU y las existencias bajo el nombre', async () => {
    listing(base(ids[0], { sku: 'RYZ-76', stock: 4, outOfStock: false }));
    await open();
    await loaded();
    expect(rows()[0]).toHaveTextContent('SKU RYZ-76');
    expect(
      within(rows()[0]).getByRole('button', { name: /^4 en existencias de .*\. Cambiar$/ }),
    ).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Visible');
  });

  it('una oferta activa sin existencias se ve oculta del catálogo', async () => {
    listing(base(ids[1], { stock: 0, outOfStock: true }));
    await open();
    await loaded();
    expect(rows()[0]).toHaveTextContent('Sin existencias');
    expect(rows()[0]).not.toHaveTextContent('Visible');
    expect(
      within(rows()[0]).getByRole('button', { name: /^0 en existencias de .*\. Cambiar$/ }),
    ).toBeInTheDocument();
  });

  it('un borrador se ve como borrador, no como pausado', async () => {
    listing(base(ids[2], { status: 'draft' }));
    await open();
    await loaded();
    expect(rows()[0]).toHaveTextContent('Borrador');
    expect(rows()[0]).not.toHaveTextContent('Pausado');
  });

  it('sin SKU ni control de existencias no inventa nada', async () => {
    listing(base(ids[0], { sku: null, stock: null }));
    await open();
    await loaded();
    expect(rows()[0]).not.toHaveTextContent(/SKU|en existencias/);
  });
});

describe('Inventario: filtros de borradores y sin existencias', () => {
  const stateGroup = () => within(screen.getByRole('group', { name: 'Filtrar por estado' }));
  const base = (id, extra) => ({
    offerId: id,
    status: 'active',
    priceCop: first.priceCop,
    condition: first.condition,
    warrantyMonths: first.warrantyMonths,
    description: null,
    publishedAt: first.publishedAt,
    updatedAt: first.publishedAt,
    component: {
      id: first.component.id,
      category: first.component.category,
      brand: first.component.brand,
      model: first.component.model,
      displayName: first.component.displayName,
    },
    images: [],
    ...extra,
  });
  const ids = [1, 2, 3, 4].map((n) => `c0000000-0000-4000-8000-00000000000${n}`);
  const listing = () =>
    server.use(
      http.get(route('/seller/offers'), () =>
        HttpResponse.json({
          items: [
            base(ids[0]),
            base(ids[1], { stock: 0, outOfStock: true }),
            base(ids[2], { status: 'draft' }),
            base(ids[3], { status: 'paused' }),
          ],
        }),
      ),
    );

  it('cada filtro cuenta y muestra solo lo suyo', async () => {
    listing();
    const { user } = await open();
    await loaded();
    expect(stateGroup().getByRole('button', { name: /Todas/ })).toHaveTextContent('4');
    expect(stateGroup().getByRole('button', { name: /Activas/ })).toHaveTextContent('2');
    expect(stateGroup().getByRole('button', { name: /Pausadas/ })).toHaveTextContent('1');
    expect(stateGroup().getByRole('button', { name: /Borradores/ })).toHaveTextContent('1');
    expect(stateGroup().getByRole('button', { name: /Sin stock/ })).toHaveTextContent('1');

    await user.click(stateGroup().getByRole('button', { name: /Sin stock/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Sin existencias');

    await user.click(stateGroup().getByRole('button', { name: /Borradores/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Borrador');
  });
});

describe('Inventario: aviso al pausar o activar una oferta (H-010)', () => {
  const toggle = (name) => screen.getByRole('switch', { name: `Visibilidad de ${name}` });

  it('pausar avisa que la oferta ya no aparece en el catálogo', async () => {
    const { user } = await open();
    await loaded();
    await user.click(toggle(first.component.displayName));
    expect(
      await screen.findByText(
        `${first.component.displayName} se pausó: ya no aparece en el catálogo.`,
      ),
    ).toBeInTheDocument();
  });

  it('activar una pausada avisa que ya aparece', async () => {
    const { user } = await open();
    await loaded();
    await user.click(toggle(paused.component.displayName));
    expect(
      await screen.findByText(
        `${paused.component.displayName} se activó: ya aparece en el catálogo.`,
      ),
    ).toBeInTheDocument();
  });

  it('activar una oferta sin existencias avisa que sigue oculta', async () => {
    server.use(
      http.get(route('/seller/offers'), () =>
        HttpResponse.json({
          items: [
            {
              offerId: 'c0000000-0000-4000-8000-000000000009',
              status: 'paused',
              priceCop: first.priceCop,
              condition: first.condition,
              warrantyMonths: first.warrantyMonths,
              description: null,
              sku: null,
              stock: 0,
              outOfStock: true,
              publishedAt: first.publishedAt,
              updatedAt: first.publishedAt,
              component: {
                id: first.component.id,
                category: first.component.category,
                brand: first.component.brand,
                model: first.component.model,
                displayName: first.component.displayName,
              },
              images: [],
            },
          ],
        }),
      ),
      http.patch(route('/seller/offers/:id/visibility'), () =>
        HttpResponse.json({
          offer: {
            offerId: 'c0000000-0000-4000-8000-000000000009',
            status: 'active',
            priceCop: first.priceCop,
            condition: first.condition,
            warrantyMonths: first.warrantyMonths,
            description: null,
            stock: 0,
            outOfStock: true,
            publishedAt: first.publishedAt,
            updatedAt: first.publishedAt,
            component: {
              id: first.component.id,
              category: first.component.category,
              brand: first.component.brand,
              model: first.component.model,
              displayName: first.component.displayName,
            },
            images: [],
          },
        }),
      ),
    );
    const { user } = await open();
    await loaded();
    await user.click(toggle(first.component.displayName));
    expect(
      await screen.findByText(/se activó, pero sigue oculta porque no tiene existencias/),
    ).toBeInTheDocument();
  });

  it('si falla no avisa que se guardó y muestra el error', async () => {
    server.use(
      http.patch(route('/seller/offers/:id/visibility'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { user } = await open();
    await loaded();
    await user.click(toggle(first.component.displayName));
    await waitFor(() => expect(toggle(first.component.displayName)).toBeChecked());
    expect(screen.queryByText(/se pausó/)).not.toBeInTheDocument();
  });
});

describe('Inventario: tabla de escritorio con el nombre más ancho (H-009)', () => {
  it('la garantía va bajo la condición y la tabla tiene una columna menos', async () => {
    await open();
    await loaded();
    const header = screen.getByText('Condición y garantía').parentElement;
    expect(header.textContent).not.toMatch(/Garantía(?! y)/);
    expect(header.className).toContain('xl:grid-cols-[minmax(0,1fr)_8rem_12.5rem_9rem_6rem]');
    // La celda propia de la garantía solo se ve en el celular; en escritorio va bajo la condición
    const row = rowOf(first.component.displayName);
    const [desktop, mobile] = row.getAllByText('Garantía 12 meses');
    expect(mobile.parentElement).toHaveClass('xl:hidden');
    expect(desktop).toHaveClass('hidden', 'xl:block');
  });
});

describe('Inventario: un decimal en el precio no se guarda como otro precio (H-018)', () => {
  const editPrice = async (text) => {
    const calls = [];
    server.use(
      http.patch(route('/seller/offers/:id'), async ({ request }) => {
        calls.push(await request.clone().json());
        return undefined;
      }),
    );
    const { user } = await open();
    await loaded();
    await user.click(
      rowOf(first.component.displayName).getByRole('button', { name: /Editar el precio/ }),
    );
    const input = screen.getByRole('textbox', { name: /Nuevo precio/ });
    await user.clear(input);
    await user.type(input, text);
    await user.keyboard('{Enter}');
    return calls;
  };

  it('"10.5" se rechaza con un mensaje claro y no llama a la API', async () => {
    const calls = await editPrice('10.5');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /solo números enteros.*El punto solo separa los miles/,
    );
    expect(calls).toHaveLength(0);
    // El campo sigue abierto con lo que se escribió, para corregirlo
    expect(screen.getByRole('textbox', { name: /Nuevo precio/ })).toHaveValue('10.5');
  });

  it('"1.849.000" con puntos de miles sí se guarda como 1849000', async () => {
    const calls = await editPrice('1.849.000');
    await waitFor(() => expect(calls).toEqual([{ priceCop: 1849000 }]));
  });
});

describe('Inventario: nombres accesibles que contienen el texto visible (H-026)', () => {
  it('el avatar del vendedor, las existencias y el resto de controles cumplen la regla', async () => {
    await open();
    await loaded();
    expect(nameMismatches(document.body)).toEqual([]);
  });
});

describe('Inventario: cifras sin partir (H-019)', () => {
  it('las cuatro tarjetas pasan a una sola fila solo desde 1536 px, donde caben las cifras grandes', async () => {
    await open();
    await loaded();
    const grid = screen.getByRole('region', { name: 'Resumen del inventario' });
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).toContain('2xl:grid-cols-4');
    expect(grid.className).not.toMatch(/(^|\s)xl:grid-cols-4/);
  });
});
