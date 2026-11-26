import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { components } from '../mocks/data.js';
import { server } from '../mocks/node.js';
import { renderApp } from '../test/utils.jsx';

const route = (path) => `*/api/v1${path}`;
const ryzen = components.find((item) => item.displayName.includes('Ryzen 5 7600'));

const box = () => screen.getByRole('combobox', { name: /buscar componentes/i });
const open = () => {
  const utils = renderApp('/');
  return { ...utils, user: userEvent.setup() };
};
const listbox = () => screen.findByRole('listbox', { name: 'Sugerencias de búsqueda' });

describe('Buscador: sugerencias (HU-03)', () => {
  it('es un combobox con lista que se anuncia cerrada hasta que hay sugerencias', async () => {
    const { user } = open();
    expect(box()).toHaveAttribute('aria-autocomplete', 'list');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    await user.type(box(), 'ryzen');
    await listbox();
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
  });

  it('con una sola letra no pide sugerencias', async () => {
    let calls = 0;
    server.use(
      http.get(route('/catalog/search'), () => {
        calls += 1;
        return HttpResponse.json({ items: [] });
      }),
    );
    const { user } = open();
    await user.type(box(), 'r');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(calls).toBe(0);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('no pide una búsqueda por cada letra: espera a que se deje de escribir', async () => {
    const terms = [];
    server.use(
      http.get(route('/catalog/search'), ({ request }) => {
        terms.push(new URL(request.url).searchParams.get('q'));
        return HttpResponse.json({ items: [] });
      }),
    );
    const { user } = open();
    await user.type(box(), 'rtx 40');
    await waitFor(() => expect(terms).toHaveLength(1));
    expect(terms).toEqual(['rtx 40']);
  });

  it('muestra piezas con su categoría y su precio más bajo, y una opción para ver todo', async () => {
    const { user } = open();
    await user.type(box(), 'ryzen');
    const list = within(await listbox());
    const options = list.getAllByRole('option');
    expect(options.length).toBeGreaterThan(2);
    expect(options[0]).toHaveTextContent(/Ryzen/);
    expect(options[0]).toHaveTextContent(/Procesadores · desde \$ [\d.]+ COP/);
    expect(options.at(-1)).toHaveTextContent('Ver todos los resultados de «ryzen»');
    // El anuncio para lectores de pantalla dice cuántas hay
    expect(document.querySelector('form [aria-live="polite"]')).toHaveTextContent(
      /\d+ sugerencias/,
    );
  });

  it('las flechas recorren las sugerencias y Enter abre la ficha de la pieza elegida', async () => {
    const { user, router } = open();
    await user.type(box(), 'ryzen 5 7600');
    await listbox();
    await user.keyboard('{ArrowDown}');
    const first = screen.getAllByRole('option')[0];
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(box()).toHaveAttribute('aria-activedescendant', first.id);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/producto/${ryzen.id}`));
    expect(box()).toHaveValue('');
  });

  it('la flecha hacia arriba desde el campo va a la última opción y las flechas dan la vuelta', async () => {
    const { user } = open();
    await user.type(box(), 'ryzen');
    await listbox();
    const options = screen.getAllByRole('option');
    await user.keyboard('{ArrowUp}');
    expect(options.at(-1)).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('pulsar una sugerencia con el ratón abre su ficha', async () => {
    const { user, router } = open();
    await user.type(box(), 'ryzen 5 7600');
    await listbox();
    await user.click(screen.getAllByRole('option')[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/producto/${ryzen.id}`));
  });

  it('Enter sin elegir ninguna sugerencia busca en el catálogo', async () => {
    const { user, router } = open();
    await user.type(box(), 'ryzen 7');
    await listbox();
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/catalogo');
    expect(router.state.location.search).toBe('?q=ryzen+7');
  });

  it('la última opción lleva a todos los resultados del catálogo', async () => {
    const { user, router } = open();
    await user.type(box(), 'ryzen');
    await listbox();
    await user.click(screen.getByRole('option', { name: /Ver todos los resultados/ }));
    expect(router.state.location.pathname).toBe('/catalogo');
    expect(router.state.location.search).toBe('?q=ryzen');
  });

  it('Escape cierra las sugerencias y deja el texto escrito', async () => {
    const { user } = open();
    await user.type(box(), 'ryzen');
    await listbox();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box()).toHaveValue('ryzen');
    expect(box()).toHaveFocus();
  });

  it('Escape con la lista abierta no deja que el navegador vacíe el campo', async () => {
    const { user } = open();
    await user.type(box(), 'ryzen');
    await listbox();
    // fireEvent devuelve false si el evento se canceló (preventDefault)
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    // Con la lista cerrada, Escape vuelve a su efecto normal de vaciar el campo
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(true);
  });

  it('al salir del campo con Tab se cierran', async () => {
    const { user } = open();
    await user.type(box(), 'ryzen');
    await listbox();
    await user.tab();
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('sin coincidencias lo dice y Enter sigue buscando en el catálogo', async () => {
    const { user, router } = open();
    await user.type(box(), 'zzzzzz');
    expect(await screen.findByText(/Sin coincidencias/)).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(router.state.location.search).toBe('?q=zzzzzz');
  });

  it('si el servidor falla avisa, sin romper la búsqueda normal', async () => {
    server.use(
      http.get(route('/catalog/search'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { user, router } = open();
    await user.type(box(), 'ryzen');
    expect(await screen.findByText(/No pudimos cargar las sugerencias/)).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/catalogo');
  });

  it('una pieza sin ofertas dice que aún no tiene precio', async () => {
    server.use(
      http.get(route('/catalog/search'), () =>
        HttpResponse.json({
          items: [
            {
              id: ryzen.id,
              category: 'cpu',
              brand: 'AMD',
              model: 'Ryzen 5 7600',
              displayName: 'AMD Ryzen 5 7600',
              minPriceCop: null,
              offersCount: 0,
            },
          ],
        }),
      ),
    );
    const { user } = open();
    await user.type(box(), 'ryzen');
    expect((await screen.findAllByRole('option'))[0]).toHaveTextContent('sin ofertas por ahora');
  });
});
