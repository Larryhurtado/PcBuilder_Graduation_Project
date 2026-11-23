import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { offers as dataOffers, stores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';

const [, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;
const mine = dataOffers.filter((offer) => offer.store.id === stores[0].id);

const open = async () => {
  signInMock(seller);
  const utils = renderApp('/vendedor');
  await screen.findByRole('navigation', { name: 'Panel comercial' });
  return { ...utils, user: userEvent.setup() };
};
const bell = () => screen.findByRole('button', { name: /^Notificaciones/ });
const panel = () => within(screen.getByRole('region', { name: 'Notificaciones' }));
const openPanel = async () => {
  const utils = await open();
  await utils.user.click(await bell());
  return { ...utils, box: panel() };
};
const respond = (items, unreadCount = items.filter((item) => !item.read).length) =>
  server.use(
    http.get(route('/seller/notifications'), () => HttpResponse.json({ items, unreadCount })),
  );
const note = (n, extra = {}) => ({
  id: `e0000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  kind: 'offer_low_stock',
  title: `Aviso ${n}`,
  body: `Detalle ${n}`,
  data: { offerId: mine[0].offerId, stock: 2 },
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  read: false,
  ...extra,
});

describe('Campana de notificaciones', () => {
  it('muestra cuántas hay sin leer en la insignia y en el nombre accesible', async () => {
    await open();
    const button = await bell();
    await waitFor(() => expect(button).toHaveAccessibleName('Notificaciones, 2 sin leer'));
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('sin notificaciones sin leer no hay insignia', async () => {
    respond([note(1, { read: true })]);
    await open();
    expect(await bell()).toHaveAccessibleName('Notificaciones');
  });

  it('desde 10 sin leer la insignia dice 9+', async () => {
    respond(Array.from({ length: 12 }, (_, index) => note(index + 10)));
    await open();
    const button = await bell();
    await waitFor(() => expect(button).toHaveTextContent('9+'));
    expect(button).toHaveAccessibleName('Notificaciones, 12 sin leer');
  });

  it('al abrirla lista las notificaciones con su tipo, hora y estado de lectura', async () => {
    const { box } = await openPanel();
    const items = await box.findAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Poco stock');
    expect(items[0]).toHaveTextContent('hace 12 min');
    expect(items[0]).toHaveTextContent('(sin leer)');
    expect(items[0]).toHaveTextContent('Actualizar existencias');
    expect(items[2]).toHaveTextContent('Tu tienda fue aprobada');
    expect(items[2]).not.toHaveTextContent('(sin leer)');
  });

  it('tocar una lleva a editar esa oferta, la marca leída y cierra el panel', async () => {
    const { box, user, router } = await openPanel();
    await user.click((await box.findAllByRole('link'))[0]);
    await waitFor(() =>
      expect(router.state.location.pathname + router.state.location.search).toBe(
        `/vendedor/publicar?editar=${mine[0].offerId}`,
      ),
    );
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
    await waitFor(async () =>
      expect(await bell()).toHaveAccessibleName('Notificaciones, 1 sin leer'),
    );
  });

  it('"Marcar todas como leídas" apaga la insignia y el botón desaparece', async () => {
    const { box, user } = await openPanel();
    await user.click(await box.findByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notificaciones'));
    expect(box.queryByRole('button', { name: 'Marcar todas como leídas' })).not.toBeInTheDocument();
    expect(box.queryByText('(sin leer)')).not.toBeInTheDocument();
  });

  it('Escape cierra el panel y devuelve el foco a la campana', async () => {
    const { user } = await openPanel();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
    expect(await bell()).toHaveFocus();
  });

  it('un clic fuera cierra el panel', async () => {
    const { user } = await openPanel();
    await user.click(screen.getByRole('main'));
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
  });

  it('sin notificaciones dice que está al día', async () => {
    respond([]);
    const { box } = await openPanel();
    expect(await box.findByText('Estás al día')).toBeInTheDocument();
  });

  it('un tipo que el portal no conoce se muestra sin enlace', async () => {
    respond([note(1, { kind: 'algo_nuevo', title: 'Novedad', data: {} })]);
    const { box } = await openPanel();
    expect(await box.findByRole('button', { name: /Novedad/ })).toBeInTheDocument();
    expect(box.queryByRole('link')).not.toBeInTheDocument();
  });

  it('si no cargan ofrece reintentar', async () => {
    server.use(http.get(route('/seller/notifications'), () => HttpResponse.error()));
    const { box, user } = await openPanel();
    expect(await box.findByRole('alert')).toHaveTextContent('No pudimos cargar tus notificaciones');
    respond([note(1)]);
    await user.click(box.getByRole('button', { name: 'Reintentar' }));
    expect(await box.findByText('Aviso 1')).toBeInTheDocument();
  });

  it('si falla al marcar leída, la insignia vuelve a lo que era', async () => {
    server.use(
      http.post(route('/seller/notifications/:id/read'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { box, user, router } = await openPanel();
    await user.click((await box.findAllByRole('link'))[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/vendedor/publicar'));
    await waitFor(async () =>
      expect(await bell()).toHaveAccessibleName('Notificaciones, 2 sin leer'),
    );
  });
});
