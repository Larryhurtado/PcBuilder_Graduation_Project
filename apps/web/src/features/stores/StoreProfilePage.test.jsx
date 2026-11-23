import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { offers as allOffers, publicStores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';
import { useBuildStore } from '../builder/store.js';

beforeEach(() => useBuildStore.setState({ parts: {} }));

const store = publicStores.find((s) => s.name === 'TecnoPasarela Cali');
const storeOffers = allOffers.filter((o) => o.store.id === store.id);

const open = async (path = `/tiendas/${store.id}`) => {
  const utils = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: store.name });
  return utils;
};
const catalog = () => within(screen.getByRole('region', { name: 'Ofertas de la tienda' }));
const cards = () => catalog().findAllByRole('article');
const prices = () =>
  catalog()
    .getAllByText(/^\$ [\d.]+ COP$/)
    .map((el) => Number(el.textContent.replace(/\D/g, '')));
const search = (router) => new URLSearchParams(router.state.location.search);

describe('Perfil de tienda: cabecera', () => {
  it('muestra nombre, verificación, ubicación y número de WhatsApp reales', async () => {
    await open();
    expect(document.title).toBe('TecnoPasarela Cali · PcBuilder');
    expect(screen.getAllByText('Comercio verificado').length).toBeGreaterThan(0);
    expect(screen.getByText(store.description)).toBeInTheDocument();
    expect(screen.getAllByText(store.commercialCenter).length).toBeGreaterThan(0);
    expect(screen.getByText(store.address)).toBeInTheDocument();
    expect(screen.getByText('+57 300 000 0001')).toBeInTheDocument();
    const summary = within(screen.getByRole('complementary', { name: 'Resumen de la tienda' }));
    expect(summary.getByText(String(store.offersCount))).toBeInTheDocument();
    expect(summary.getByText('ofertas activas')).toBeInTheDocument();
  });

  it('el breadcrumb vuelve al directorio', async () => {
    await open();
    const nav = within(screen.getByRole('navigation', { name: 'Ruta de navegación' }));
    expect(nav.getByRole('link', { name: 'Tiendas' })).toHaveAttribute('href', '/tiendas');
    expect(nav.getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/');
  });

  it('el botón de WhatsApp abre el chat de la tienda', async () => {
    await open();
    const link = screen.getByRole('link', { name: `Escribir a ${store.name} por WhatsApp` });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/573000000001\?text=/);
  });

  it('compartir el perfil copia el enlace de la tienda y lo avisa', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /Compartir perfil/ }));
    expect(await screen.findByText('Enlace del perfil copiado.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/tiendas/${store.id}`,
    );
    expect(screen.queryByRole('link', { name: 'Ver armador' })).not.toBeInTheDocument();
  });

  it('si el navegador no deja copiar lo dice', async () => {
    const user = userEvent.setup();
    await open();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denegado'));
    await user.click(screen.getByRole('button', { name: /Compartir perfil/ }));
    expect(await screen.findByText(/No se pudo copiar el enlace/)).toBeInTheDocument();
  });

  it('las tres tarjetas muestran el dato principal y el detalle de la tienda', async () => {
    await open();
    const place = screen.getByText('Ubicación').closest('div').parentElement;
    expect(within(place).getByText(store.commercialCenter)).toBeInTheDocument();
    expect(within(place).getByText(store.address)).toBeInTheDocument();
    expect(within(place).getByText(/Valle del Cauca/)).toBeInTheDocument();
    const whatsapp = screen.getByText('WhatsApp', { selector: 'p' }).closest('div').parentElement;
    expect(within(whatsapp).getByText('+57 300 000 0001')).toBeInTheDocument();
    expect(within(whatsapp).getByText(/confirma la disponibilidad/)).toBeInTheDocument();
  });

  it('la tarjeta de ubicación enlaza a un mapa con la dirección', async () => {
    await open();
    const link = screen.getByRole('link', { name: /Ver en el mapa/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    const url = new URL(link.getAttribute('href'));
    expect(url.hostname).toBe('www.google.com');
    expect(url.searchParams.get('query')).toContain(store.address);
  });

  it('sin dirección ni centro comercial no inventa la tarjeta de ubicación', async () => {
    server.use(
      http.get('*/api/v1/stores/:id', () =>
        HttpResponse.json({
          ...store,
          commercialCenter: null,
          address: null,
          city: null,
          department: null,
        }),
      ),
    );
    await open();
    expect(screen.queryByText('Ubicación')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ver en el mapa/ })).not.toBeInTheDocument();
  });

  it('no inventa datos que la API no entrega', async () => {
    await open();
    expect(document.body).not.toHaveTextContent(
      /NIT|Horario|Medios de pago|Índice de confiabilidad|DIAN|respuesta en/i,
    );
  });

  it('una tienda sin WhatsApp muestra el botón deshabilitado y "No disponible"', async () => {
    server.use(
      http.get('*/api/v1/stores/:id', () => HttpResponse.json({ ...store, whatsappE164: null })),
    );
    await open();
    expect(
      screen.getByRole('link', { name: `WhatsApp no disponible para ${store.name}` }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('No disponible')).toBeInTheDocument();
  });
});

describe('Perfil de tienda: ofertas', () => {
  it('lista solo las ofertas de esa tienda', async () => {
    await open();
    const found = await cards();
    expect(found).toHaveLength(storeOffers.length);
    for (const card of found) {
      expect(within(card).getByText(store.name)).toBeInTheDocument();
    }
    expect(catalog().getByText(`Mostrando ${storeOffers.length} ofertas`)).toBeInTheDocument();
  });

  it('filtra por categoría y lo guarda en la URL', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await cards();

    await user.click(catalog().getByRole('button', { name: 'Procesadores' }));
    await waitFor(() => expect(search(router).get('category')).toBe('cpu'));
    const cpus = storeOffers.filter((o) => o.component.category === 'cpu');
    await waitFor(async () => expect(await cards()).toHaveLength(cpus.length));
    expect(catalog().getByRole('button', { name: 'Procesadores' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(catalog().getByRole('button', { name: 'Todas' }));
    await waitFor(() => expect(search(router).has('category')).toBe(false));
  });

  it('ordena por menor y mayor precio', async () => {
    const user = userEvent.setup();
    await open();
    await cards();
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Ordenar ofertas de la tienda' }),
      'price_asc',
    );
    await waitFor(() => {
      const list = prices();
      expect(list).toEqual([...list].sort((a, b) => a - b));
    });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Ordenar ofertas de la tienda' }),
      'price_desc',
    );
    await waitFor(() => {
      const list = prices();
      expect(list).toEqual([...list].sort((a, b) => b - a));
    });
  });

  it('busca dentro del inventario de la tienda', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await cards();
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar en el inventario de la tienda' }),
      'ryzen',
    );
    await waitFor(() => expect(search(router).get('q')).toBe('ryzen'));
    await waitFor(async () => {
      const found = await cards();
      expect(found.length).toBeGreaterThan(0);
      for (const card of found) expect(card).toHaveTextContent(/ryzen/i);
    });
  });

  it('sin coincidencias ofrece quitar los filtros', async () => {
    const user = userEvent.setup();
    await open(`/tiendas/${store.id}?q=zzzz`);
    expect(
      await screen.findByRole('heading', { name: /no tiene ofertas con esos filtros/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar los filtros' }));
    expect(await cards()).toHaveLength(storeOffers.length);
  });

  it('una tienda sin ofertas lo dice y ofrece ver otras tiendas', async () => {
    server.use(
      http.get('*/api/v1/offers', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    await open();
    expect(
      await screen.findByRole('heading', { name: 'Esta tienda no tiene ofertas activas' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver otras tiendas' })).toHaveAttribute(
      'href',
      '/tiendas',
    );
  });

  it('"Cargar más" trae la siguiente página', async () => {
    const user = userEvent.setup();
    const [first, second] = [storeOffers[0], storeOffers[1]];
    server.use(
      http.get('*/api/v1/offers', ({ request }) => {
        const next = new URL(request.url).searchParams.get('cursor');
        return HttpResponse.json(
          next
            ? { items: [second], nextCursor: null }
            : { items: [first], nextCursor: 'siguiente' },
        );
      }),
    );
    await open();
    expect(await cards()).toHaveLength(1);
    expect(catalog().getByText('Mostrando 1 oferta (hay más)')).toBeInTheDocument();
    await user.click(catalog().getByRole('button', { name: 'Cargar más ofertas' }));
    await waitFor(async () => expect(await cards()).toHaveLength(2));
    expect(catalog().queryByRole('button', { name: 'Cargar más ofertas' })).not.toBeInTheDocument();
  });

  it('si fallan las ofertas muestra el error con reintento sin tumbar el perfil', async () => {
    server.use(http.get('*/api/v1/offers', () => HttpResponse.error()));
    await open();
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: store.name })).toBeInTheDocument();
  });

  it('"Al ensamble" agrega la pieza al armado y avisa', async () => {
    const user = userEvent.setup();
    await open();
    const [card] = await cards();
    await user.click(within(card).getByRole('button', { name: /Agregar al armado/ }));
    expect(Object.keys(useBuildStore.getState().parts)).toHaveLength(1);
    expect(screen.getByText(/se agregó a tu armado/)).toBeInTheDocument();
  });
});

describe('Perfil de tienda: estados', () => {
  it('una tienda inexistente muestra una pantalla amable', async () => {
    renderApp('/tiendas/99999999-9999-4999-8999-999999999999');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Esta tienda no está disponible' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver todas las tiendas' })).toHaveAttribute(
      'href',
      '/tiendas',
    );
  });

  it('un fallo de red muestra el error con reintento', async () => {
    server.use(http.get('*/api/v1/stores/:id', () => HttpResponse.error()));
    renderApp(`/tiendas/${store.id}`);
    expect(
      await screen.findByRole('button', { name: 'Reintentar' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('mientras carga muestra un marcador', () => {
    renderApp(`/tiendas/${store.id}`);
    expect(screen.getByRole('status', { name: 'Cargando tienda' })).toBeInTheDocument();
  });
});

describe('Perfil de tienda: horario, contacto y logo', () => {
  const withExtras = (extra) =>
    server.use(
      http.get('*/api/v1/stores/:id', ({ params }) =>
        params.id === store.id ? HttpResponse.json({ ...store, ...extra }) : undefined,
      ),
    );

  it('sin horario ni contacto no aparecen esas tarjetas', async () => {
    await open();
    expect(screen.queryByText('Horario de atención')).not.toBeInTheDocument();
    expect(screen.queryByText('Contacto')).not.toBeInTheDocument();
  });

  it('muestra la semana con los días que tienen información y la nota', async () => {
    withExtras({
      openingHours: {
        monday: { open: '09:00', close: '18:00' },
        saturday: { open: '10:00', close: '14:00' },
        sunday: null,
        notes: 'Festivos cerrado',
      },
    });
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Lunes')).toBeInTheDocument();
    expect(card.getAllByText('09:00 – 18:00').length).toBeGreaterThan(0);
    expect(card.getAllByText('10:00 – 14:00').length).toBeGreaterThan(0);
    expect(card.getAllByText('Cerrado').length).toBeGreaterThan(0);
    expect(card.queryByText('Martes')).not.toBeInTheDocument();
    expect(card.getByText('Festivos cerrado')).toBeInTheDocument();
  });

  it('con todos los días cerrados dice "Hoy cerrado"', async () => {
    const closed = Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => [
        day,
        null,
      ]),
    );
    withExtras({ openingHours: closed });
    await open();
    expect(await screen.findByText('Hoy cerrado')).toBeInTheDocument();
  });

  it('el correo y el sitio web son enlaces; el sitio se abre en otra pestaña', async () => {
    withExtras({ contactEmail: 'ventas@tecno.com', website: 'https://tecno.com/' });
    await open();
    expect(await screen.findByRole('link', { name: 'Escribir un correo' })).toHaveAttribute(
      'href',
      'mailto:ventas@tecno.com',
    );
    const web = screen.getByRole('link', { name: /tecno\.com/ });
    expect(web).toHaveAttribute('href', 'https://tecno.com/');
    expect(web).toHaveAttribute('target', '_blank');
    expect(web).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('con solo el sitio web ofrece visitarlo', async () => {
    withExtras({ website: 'https://tecno.com' });
    await open();
    expect(await screen.findByRole('link', { name: /Visitar el sitio web/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Escribir un correo' })).not.toBeInTheDocument();
  });

  it('el logo reemplaza a las iniciales', async () => {
    withExtras({ logoUrl: 'https://example.test/logo.png' });
    await open();
    await waitFor(() =>
      expect(document.querySelector('h1').closest('div.flex').querySelector('img')).toHaveAttribute(
        'src',
        'https://example.test/logo.png',
      ),
    );
  });

  it('sin logo se ven las iniciales de la tienda', async () => {
    await open();
    const header = document.querySelector('h1').closest('div.flex');
    expect(header.querySelector('img')).toBeNull();
    expect(header.textContent).toContain('TC');
  });
});

describe('Perfil de tienda: tarjeta de horario compacta', () => {
  const week = (open = '09:00', close = '18:00') =>
    Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => [
        day,
        { open, close },
      ]),
    );
  const withHours = (openingHours) =>
    server.use(
      http.get('*/api/v1/stores/:id', ({ params }) =>
        params.id === store.id ? HttpResponse.json({ ...store, openingHours }) : undefined,
      ),
    );
  // Hora de Colombia = UTC − 5. El lunes 23 de noviembre de 2026 a las 10:00 allá son las 15:00Z.
  const at = (iso) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
  };
  afterEach(() => vi.useRealTimers());

  it('dentro del horario dice "Abierto hasta las…" y el horario de hoy', async () => {
    at('2026-11-23T15:00:00Z');
    withHours(week());
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Abierto hasta las 18:00')).toBeInTheDocument();
    expect(card.getByText('Hoy 09:00 – 18:00')).toBeInTheDocument();
  });

  it('antes de abrir dice a qué hora abre hoy', async () => {
    at('2026-11-23T12:00:00Z'); // 07:00 en Colombia
    withHours(week());
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Abre hoy a las 09:00')).toBeInTheDocument();
  });

  it('después de cerrar dice que cerró por hoy y deja ver el horario', async () => {
    at('2026-11-24T00:30:00Z'); // lunes 19:30 en Colombia
    withHours(week());
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Cerrado por hoy')).toBeInTheDocument();
    expect(card.getByText('Hoy 09:00 – 18:00')).toBeInTheDocument();
  });

  it('un día que no abre dice "Hoy cerrado" sin repetir un horario', async () => {
    at('2026-11-22T15:00:00Z'); // domingo
    withHours({ ...week(), sunday: null });
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Hoy cerrado')).toBeInTheDocument();
    expect(card.queryByText(/^Hoy \d/)).not.toBeInTheDocument();
  });

  it('un día sin información en el horario usa el título general', async () => {
    at('2026-11-23T15:00:00Z');
    withHours({ tuesday: { open: '09:00', close: '18:00' } });
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getAllByText('Horario de atención').length).toBeGreaterThan(0);
    expect(card.queryByText(/Abierto hasta/)).not.toBeInTheDocument();
  });

  it('la semana completa va plegada y se abre con "Ver horario de la semana"', async () => {
    at('2026-11-23T15:00:00Z');
    withHours(week());
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    const details = card.getByText('Ver horario de la semana').closest('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(card.getByText('Ver horario de la semana'));
    expect(details).toHaveAttribute('open');
    expect(card.getByText('Lunes')).toHaveClass('font-semibold');
    expect(card.getByText('Martes')).not.toHaveClass('font-semibold');
  });

  it('las tarjetas se reparten el ancho sin dejar una sola abajo', async () => {
    withHours(week());
    await open();
    const grid = (await screen.findByLabelText('Horario de atención')).parentElement;
    expect(grid.className).toContain('flex-wrap');
    expect(grid.className).not.toContain('grid-cols');
    // Cada tarjeta crece para llenar su fila
    expect(screen.getByLabelText('Horario de atención').className).toContain('flex-1');
  });

  it('un horario de solo nota sigue mostrando la nota', async () => {
    at('2026-11-23T15:00:00Z');
    withHours({ notes: 'Solo con cita previa' });
    await open();
    const card = within(await screen.findByLabelText('Horario de atención'));
    expect(card.getByText('Solo con cita previa')).toBeInTheDocument();
    expect(card.queryByText('Ver horario de la semana')).not.toBeInTheDocument();
  });
});
