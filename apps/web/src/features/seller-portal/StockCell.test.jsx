import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { offers as dataOffers, stores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';

const [, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;
const first = dataOffers.find((offer) => offer.store.id === stores[0].id);
const NAME = first.component.displayName;

const base = {
  offerId: 'd0000000-0000-4000-8000-000000000001',
  status: 'active',
  priceCop: first.priceCop,
  condition: first.condition,
  warrantyMonths: first.warrantyMonths,
  description: null,
  sku: null,
  publishedAt: first.publishedAt,
  updatedAt: first.publishedAt,
  component: {
    id: first.component.id,
    category: first.component.category,
    brand: first.component.brand,
    model: first.component.model,
    displayName: NAME,
  },
  images: [],
};

let current;
let patches;
let failNext;
beforeEach(() => {
  patches = [];
  failNext = false;
});

/** Un inventario de una sola oferta con el stock dado; los PATCH se guardan y se registran. */
const withStock = (stock) => {
  current = { ...base, stock, outOfStock: stock === 0 };
  server.use(
    http.get(route('/seller/offers'), () => HttpResponse.json({ items: [current] })),
    http.patch(route('/seller/offers/:id'), async ({ request }) => {
      const body = await request.json();
      patches.push(body);
      if (failNext) {
        failNext = false;
        return HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        );
      }
      current = { ...current, ...body, outOfStock: body.stock === 0 };
      return HttpResponse.json({ offer: current });
    }),
  );
};

const open = async () => {
  signInMock(seller);
  const utils = renderApp('/vendedor/inventario');
  await screen.findByRole('heading', { level: 1, name: 'Gestión de inventario y ofertas' });
  await screen.findByRole('switch', { name: `Visibilidad de ${NAME}` });
  return { ...utils, user: userEvent.setup() };
};
const minus = () => screen.getByRole('button', { name: `Restar 1 a las existencias de ${NAME}` });
const plus = () => screen.getByRole('button', { name: `Sumar 1 a las existencias de ${NAME}` });
const number = (n) => screen.getByRole('button', { name: `Existencias de ${NAME}: ${n}. Cambiar` });

describe('Existencias: − y +', () => {
  it('un toque en − resta 1 de inmediato y se guarda como un solo cambio', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(minus());
    expect(number(3)).toBeInTheDocument();
    await waitFor(() => expect(patches).toEqual([{ stock: 3 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 3.`)).toBeInTheDocument();
  });

  it('varios toques seguidos se guardan juntos, con un solo aviso desde el valor original', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(minus());
    await user.click(minus());
    await user.click(minus());
    expect(number(1)).toBeInTheDocument();
    await waitFor(() => expect(patches).toEqual([{ stock: 1 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 1.`)).toBeInTheDocument();
  });

  it('+ suma 1', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(plus());
    await waitFor(() => expect(patches).toEqual([{ stock: 5 }]));
  });

  it('"Deshacer" devuelve el número anterior', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(minus());
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 3 }, { stock: 4 }]));
    expect(
      await screen.findByRole('button', { name: `Existencias de ${NAME}: 4. Cambiar` }),
    ).toBeInTheDocument();
  });

  it('en 0 el − se deshabilita y el número se ve como agotado', async () => {
    withStock(0);
    await open();
    expect(minus()).toBeDisabled();
    expect(plus()).toBeEnabled();
    expect(number(0)).toBeInTheDocument();
  });

  it('al llegar a 0 la fila pasa a "Sin existencias"', async () => {
    withStock(1);
    const { user } = await open();
    await user.click(minus());
    expect(await screen.findByText('Sin existencias')).toBeInTheDocument();
    expect(patches).toEqual([{ stock: 0 }]);
  });

  it('si falla, vuelve al número guardado y lo dice', async () => {
    withStock(4);
    failNext = true;
    const { user } = await open();
    await user.click(minus());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(number(4)).toBeInTheDocument();
    expect(screen.queryByText(/existencias 4 → 3/)).not.toBeInTheDocument();
  });
});

describe('Existencias: escribir otro número', () => {
  it('tocar el número abre un campo y Enter guarda de inmediato', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(number(4));
    const input = screen.getByLabelText(`Nuevas existencias de ${NAME}`);
    expect(input).toHaveValue('4');
    await user.clear(input);
    await user.type(input, '20{Enter}');
    await waitFor(() => expect(patches).toEqual([{ stock: 20 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 20.`)).toBeInTheDocument();
  });

  it('un valor inválido no se envía y explica qué escribir', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(number(4));
    const input = screen.getByLabelText(`Nuevas existencias de ${NAME}`);
    await user.clear(input);
    await user.type(input, 'muchas{Enter}');
    expect(await screen.findByText('Un entero de 0 a 1.000.000')).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it('Escape cancela sin guardar', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(number(4));
    await user.type(screen.getByLabelText(`Nuevas existencias de ${NAME}`), '9{Escape}');
    expect(number(4)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it('escribir el mismo número no llama a la API', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(number(4));
    await user.type(screen.getByLabelText(`Nuevas existencias de ${NAME}`), '{Enter}');
    expect(number(4)).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it('"Dejar de controlar existencias" envía null', async () => {
    withStock(4);
    const { user } = await open();
    await user.click(number(4));
    await user.click(screen.getByRole('button', { name: 'Dejar de controlar existencias' }));
    await waitFor(() => expect(patches).toEqual([{ stock: null }]));
    expect(await screen.findByText('Control de existencias quitado.')).toBeInTheDocument();
    expect(await screen.findByText('Sin control de existencias')).toBeInTheDocument();
  });
});

describe('Existencias: ofertas sin control', () => {
  it('muestran "Sin control de existencias" y ningún − ni +', async () => {
    withStock(null);
    await open();
    expect(screen.getByText('Sin control de existencias')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Restar 1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sumar 1/ })).not.toBeInTheDocument();
  });

  it('"Controlar stock" pide las unidades iniciales y activa el control', async () => {
    withStock(null);
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: `Controlar las existencias de ${NAME}` }));
    await user.type(screen.getByLabelText(`Existencias iniciales de ${NAME}`), '10{Enter}');
    await waitFor(() => expect(patches).toEqual([{ stock: 10 }]));
    expect(
      await screen.findByText('Control de existencias activado: 10 unidades.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: `Existencias de ${NAME}: 10. Cambiar` }),
    ).toBeInTheDocument();
  });

  it('"Deshacer" quita el control que se acaba de activar', async () => {
    withStock(null);
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: `Controlar las existencias de ${NAME}` }));
    await user.type(screen.getByLabelText(`Existencias iniciales de ${NAME}`), '10{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 10 }, { stock: null }]));
  });
});

describe('Existencias: negocio sin verificar', () => {
  it('los controles quedan deshabilitados', async () => {
    withStock(4);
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
    await open();
    await waitFor(() => expect(minus()).toBeDisabled());
    expect(plus()).toBeDisabled();
    expect(number(4)).toBeDisabled();
  });
});
