import { screen, waitFor, within } from '@testing-library/react';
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
const trigger = (n) =>
  screen.getByRole('button', { name: `${n} en existencias de ${NAME}. Cambiar` });
const panelQuery = () => screen.queryByRole('dialog', { name: `Existencias de ${NAME}` });
const openPanel = async (user, n = 4) => {
  await user.click(trigger(n));
  return within(screen.getByRole('dialog', { name: `Existencias de ${NAME}` }));
};
const closed = () => expect(panelQuery()).not.toBeInTheDocument();

describe('Existencias: la fila', () => {
  it('muestra solo una línea discreta, sin botones − ni + hasta abrir el panel', async () => {
    withStock(4);
    await open();
    expect(trigger(4)).toHaveTextContent('4 en existencias');
    expect(screen.queryByRole('button', { name: 'Restar 1' })).not.toBeInTheDocument();
    expect(panelQuery()).not.toBeInTheDocument();
  });

  it('con 0 existencias la línea se ve como agotada', async () => {
    withStock(0);
    await open();
    expect(trigger(0)).toHaveTextContent('0 en existencias');
    expect(trigger(0).className).toContain('text-incompatible');
  });

  it('el botón anuncia que abre un panel', async () => {
    withStock(4);
    const { user } = await open();
    expect(trigger(4)).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger(4));
    expect(trigger(4)).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Existencias: el panel', () => {
  it('abre con el número actual enfocado y "Guardar" apagado hasta que haya un cambio', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    const input = box.getByLabelText(`Nuevas existencias de ${NAME}`);
    expect(input).toHaveValue('4');
    expect(input).toHaveFocus();
    expect(box.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('− y Guardar restan 1, avisan y cierran el panel', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    expect(box.getByLabelText(`Nuevas existencias de ${NAME}`)).toHaveValue('3');
    expect(patches).toHaveLength(0);
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 3 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 3.`)).toBeInTheDocument();
    closed();
    expect(
      await screen.findByRole('button', { name: `3 en existencias de ${NAME}. Cambiar` }),
    ).toHaveFocus();
  });

  it('varios toques en − se guardan como un solo cambio', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    for (let i = 0; i < 3; i += 1) await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 1 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 1.`)).toBeInTheDocument();
  });

  it('+ suma 1', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Sumar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 5 }]));
  });

  it('las flechas ↑ ↓ del teclado suman y restan, y Enter guarda', async () => {
    withStock(4);
    const { user } = await open();
    await openPanel(user);
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowDown}{Enter}');
    await waitFor(() => expect(patches).toEqual([{ stock: 5 }]));
  });

  it('escribir otra cantidad y Enter la guarda', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    const input = box.getByLabelText(`Nuevas existencias de ${NAME}`);
    await user.clear(input);
    await user.type(input, '20{Enter}');
    await waitFor(() => expect(patches).toEqual([{ stock: 20 }]));
    expect(await screen.findByText(`${NAME}: existencias 4 → 20.`)).toBeInTheDocument();
  });

  it('un valor inválido no se envía y explica qué escribir', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    const input = box.getByLabelText(`Nuevas existencias de ${NAME}`);
    await user.clear(input);
    await user.type(input, 'muchas{Enter}');
    expect(await box.findByText('Un entero de 0 a 1.000.000')).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it('en 0 el − se deshabilita', async () => {
    withStock(0);
    const { user } = await open();
    const box = await openPanel(user, 0);
    expect(box.getByRole('button', { name: 'Restar 1' })).toBeDisabled();
    expect(box.getByRole('button', { name: 'Sumar 1' })).toBeEnabled();
  });

  it('al llegar a 0 la fila pasa a "Sin existencias"', async () => {
    withStock(1);
    const { user } = await open();
    const box = await openPanel(user, 1);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Sin existencias')).toBeInTheDocument();
    expect(patches).toEqual([{ stock: 0 }]);
  });
});

describe('Existencias: cerrar sin guardar', () => {
  it('Escape cierra, no guarda y devuelve el foco al botón', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.keyboard('{Escape}');
    closed();
    expect(trigger(4)).toHaveFocus();
    expect(patches).toHaveLength(0);
  });

  it('"Cancelar" cierra sin guardar', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Cancelar' }));
    closed();
    expect(patches).toHaveLength(0);
  });

  it('un clic fuera cierra el panel', async () => {
    withStock(4);
    const { user } = await open();
    await openPanel(user);
    await user.click(screen.getByRole('main'));
    closed();
  });

  it('volver a tocar el botón lo cierra', async () => {
    withStock(4);
    const { user } = await open();
    await openPanel(user);
    await user.click(trigger(4));
    closed();
  });

  it('al reabrirlo vuelve a mostrar lo guardado, no lo que se dejó a medias', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.keyboard('{Escape}');
    const again = await openPanel(user);
    expect(again.getByLabelText(`Nuevas existencias de ${NAME}`)).toHaveValue('4');
  });
});

describe('Existencias: deshacer y errores', () => {
  it('"Deshacer" devuelve el número anterior', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 3 }, { stock: 4 }]));
    expect(
      await screen.findByRole('button', { name: `4 en existencias de ${NAME}. Cambiar` }),
    ).toBeInTheDocument();
  });

  it('si falla, el panel sigue abierto con el error y la fila no cambia', async () => {
    withStock(4);
    failNext = true;
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    expect(await box.findByRole('alert')).toBeInTheDocument();
    expect(panelQuery()).toBeInTheDocument();
    expect(trigger(4)).toBeInTheDocument();
    expect(screen.queryByText(/existencias 4 → 3/)).not.toBeInTheDocument();
  });

  it('"Dejar de controlar existencias" envía null y avisa', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Dejar de controlar existencias' }));
    await waitFor(() => expect(patches).toEqual([{ stock: null }]));
    expect(await screen.findByText('Control de existencias quitado.')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: `Sin control de existencias de ${NAME}. Controlar`,
      }),
    ).toHaveTextContent('Sin control de existencias');
  });
});

describe('Existencias: ofertas sin control', () => {
  const controlButton = () =>
    screen.getByRole('button', { name: `Sin control de existencias de ${NAME}. Controlar` });

  it('la línea dice "Sin control de existencias" y abre el panel de activación', async () => {
    withStock(null);
    const { user } = await open();
    expect(controlButton()).toHaveTextContent('Sin control de existencias');
    await user.click(controlButton());
    const box = within(screen.getByRole('dialog', { name: `Existencias de ${NAME}` }));
    expect(box.getByText('Controlar existencias')).toBeInTheDocument();
    expect(box.queryByRole('button', { name: 'Restar 1' })).not.toBeInTheDocument();
    expect(box.getByRole('button', { name: 'Activar control' })).toBeDisabled();
    expect(
      box.queryByRole('button', { name: 'Dejar de controlar existencias' }),
    ).not.toBeInTheDocument();
  });

  it('con las unidades iniciales activa el control y se puede deshacer', async () => {
    withStock(null);
    const { user } = await open();
    await user.click(controlButton());
    const box = within(screen.getByRole('dialog', { name: `Existencias de ${NAME}` }));
    await user.type(box.getByLabelText(`Existencias iniciales de ${NAME}`), '10');
    await user.click(box.getByRole('button', { name: 'Activar control' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 10 }]));
    expect(
      await screen.findByText('Control de existencias activado: 10 unidades.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: `10 en existencias de ${NAME}. Cambiar` }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(patches).toEqual([{ stock: 10 }, { stock: null }]));
  });

  it('dejar el campo vacío no activa nada', async () => {
    withStock(null);
    const { user } = await open();
    await user.click(controlButton());
    await user.keyboard('{Enter}');
    expect(patches).toHaveLength(0);
  });
});

describe('Existencias: negocio sin verificar', () => {
  it('el botón queda deshabilitado', async () => {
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
    await waitFor(() => expect(trigger(4)).toBeDisabled());
  });
});

describe('Existencias: un decimal no se guarda como otro número (H-018)', () => {
  it('"1.5" se rechaza y no llama a la API', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    const input = box.getByLabelText(`Nuevas existencias de ${NAME}`);
    await user.clear(input);
    await user.type(input, '1.5{Enter}');
    expect(await box.findByText('Un entero de 0 a 1.000.000')).toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });

  it('"1.000" con punto de miles sí se guarda como 1000', async () => {
    withStock(4);
    const { user } = await open();
    const box = await openPanel(user);
    const input = box.getByLabelText(`Nuevas existencias de ${NAME}`);
    await user.clear(input);
    await user.type(input, '1.000{Enter}');
    await waitFor(() => expect(patches).toEqual([{ stock: 1000 }]));
  });
});

describe('Existencias: la campana se actualiza de inmediato (H-023)', () => {
  it('al bajar el stock, el aviso nuevo aparece sin esperar el sondeo de cada minuto', async () => {
    withStock(4);
    let unread = 0;
    server.use(
      http.get(route('/seller/notifications'), () =>
        HttpResponse.json({
          items: unread
            ? [
                {
                  id: 'e0000000-0000-4000-8000-000000000777',
                  kind: 'offer_low_stock',
                  title: 'Poco stock',
                  body: null,
                  data: {},
                  createdAt: new Date().toISOString(),
                  read: false,
                },
              ]
            : [],
          unreadCount: unread,
        }),
      ),
      http.patch(route('/seller/offers/:id'), async ({ request }) => {
        const body = await request.json();
        unread = 1; // la API genera la notificación al guardar el cambio
        current = { ...current, ...body, outOfStock: body.stock === 0 };
        return HttpResponse.json({ offer: current });
      }),
    );
    const { user } = await open();
    expect(await screen.findByRole('button', { name: 'Notificaciones' })).toBeInTheDocument();
    const box = await openPanel(user);
    await user.click(box.getByRole('button', { name: 'Restar 1' }));
    await user.click(box.getByRole('button', { name: 'Guardar' }));
    expect(
      await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }),
    ).toBeInTheDocument();
  });
});
