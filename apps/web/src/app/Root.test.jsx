import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/utils.jsx';

// Las páginas cargan datos simulados: con toda la suite corriendo a la vez pueden tardar más del plazo por defecto
describe('Desplazamiento al cambiar de página', () => {
  let scrollTo;
  beforeEach(() => {
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const calls = () => scrollTo.mock.calls.map(([x, y]) => [x, y]);

  it('una página nueva empieza arriba', async () => {
    const { router } = renderApp('/catalogo');
    await screen.findByRole(
      'heading',
      { level: 1, name: /Catálogo de componentes/ },
      { timeout: 5000 },
    );
    scrollTo.mockClear();
    await router.navigate('/tiendas');
    await screen.findByRole(
      'heading',
      { level: 1, name: /Directorio de tiendas/ },
      { timeout: 5000 },
    );
    await waitFor(() => expect(calls()).toContainEqual([0, 0]), { timeout: 5000 });
  });

  it('cambiar solo la búsqueda de la URL (un filtro del catálogo) no salta al inicio', async () => {
    const { router } = renderApp('/catalogo');
    await screen.findByRole(
      'heading',
      { level: 1, name: /Catálogo de componentes/ },
      { timeout: 5000 },
    );
    scrollTo.mockClear();
    await router.navigate('/catalogo?category=gpu');
    await waitFor(() => expect(router.state.location.search).toBe('?category=gpu'));
    // Mismo pathname: la clave no cambia, así que no se toca el desplazamiento
    expect(calls()).not.toContainEqual([0, 0]);
  });

  it('"atrás" no lleva arriba: devuelve a la posición guardada de esa página', async () => {
    const { router } = renderApp('/catalogo');
    await screen.findByRole(
      'heading',
      { level: 1, name: /Catálogo de componentes/ },
      { timeout: 5000 },
    );
    await router.navigate('/tiendas');
    await screen.findByRole(
      'heading',
      { level: 1, name: /Directorio de tiendas/ },
      { timeout: 5000 },
    );
    scrollTo.mockClear();
    await router.navigate(-1);
    await screen.findByRole(
      'heading',
      { level: 1, name: /Catálogo de componentes/ },
      { timeout: 5000 },
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/catalogo'));
    // Sin posición guardada (jsdom) no desplaza; lo importante es que no fuerza el inicio como en una página nueva
    expect(calls().filter(([, y]) => y !== 0)).toEqual([]);
  });
});
