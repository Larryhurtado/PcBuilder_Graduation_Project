import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../mocks/node.js';
import { duplicateLandmarks, headingSkips, nameMismatches } from '../../test/a11y.js';
import { renderApp } from '../../test/utils.jsx';
import { useBuildStore } from '../builder/store.js';

beforeEach(() => useBuildStore.setState({ parts: {} }));

const results = () => within(screen.getByRole('region', { name: 'Resultados' }));
const names = () =>
  results()
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);
const prices = () =>
  results()
    .getAllByText(/^\$ [\d.]+ COP$/)
    .map((el) => Number(el.textContent.replace(/\D/g, '')));
const search = (router) => new URLSearchParams(router.state.location.search);

/** Espera a que lleguen las ofertas del catálogo. */
const loaded = () => results().findAllByRole('heading', { level: 3 });

describe('Catálogo: resultados', () => {
  it('muestra 12 ofertas y "Cargar más" trae el resto', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo');
    expect(await loaded()).toHaveLength(12);
    expect(results().getByText('Mostrando 12 ofertas (hay más)')).toBeInTheDocument();

    await user.click(results().getByRole('button', { name: 'Cargar más ofertas' }));
    await waitFor(() => expect(names()).toHaveLength(22));
    expect(results().queryByRole('button', { name: 'Cargar más ofertas' })).not.toBeInTheDocument();
    expect(results().getByText('Mostrando 22 ofertas')).toBeInTheDocument();
  });

  it('cada tarjeta muestra nombre, precio en COP, garantía, tienda, ciudad y datos técnicos', async () => {
    renderApp('/catalogo');
    await loaded();
    const card = within(results().getAllByRole('article')[0]); // la más reciente
    expect(card.getByRole('heading', { name: 'AMD Ryzen 5 7600' })).toBeInTheDocument();
    expect(card.getByText('$ 849.000 COP')).toBeInTheDocument();
    expect(card.getByText('Garantía 12 meses')).toBeInTheDocument();
    expect(card.getByText('TecnoPasarela Cali')).toBeInTheDocument();
    expect(card.getByText('Cali • C.C. Pasarela')).toBeInTheDocument();
    expect(card.getByText('TDP 65 W')).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'AMD Ryzen 5 7600' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/producto\//),
    );
    expect(card.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toMatch(
      /^https:\/\/wa\.me\/573000000001\?text=/,
    );
  });

  it('no afirma lo que la plataforma no sabe: stock, precio anterior o sincronización en vivo', async () => {
    renderApp('/catalogo');
    await loaded();
    expect(document.body).not.toHaveTextContent(/Stock:/);
    expect(document.body).not.toHaveTextContent(/sincronización en vivo/i);
    expect(document.body).not.toHaveTextContent(/tiendas auditadas/i);
    expect(document.body).not.toHaveTextContent(/Medellín|Monterrey/);
  });

  it('sin sesión, el corazón de cada tarjeta lleva a ingresar y vuelve al catálogo', async () => {
    renderApp('/catalogo');
    await loaded();
    const hearts = await results().findAllByRole('link', {
      name: /^Ingresa para guardar .* en favoritos$/,
    });
    expect(hearts).toHaveLength(12);
    expect(hearts[0]).toHaveAttribute('href', '/ingresar?next=%2Fcatalogo');
  });

  it('las tarjetas van en 2 columnas, con la foto arriba y grande', async () => {
    renderApp('/catalogo');
    await loaded();
    const list = results().getAllByRole('article')[0].closest('ul');
    expect(list.className).toContain('sm:grid-cols-2');
    expect(list.className).not.toContain('grid-cols-3');
    const card = results().getAllByRole('article')[0];
    expect(card.className).toContain('flex-col');
    expect(card.firstElementChild.className).toContain('aspect-4/3');
  });

  it('la vista compacta muestra las mismas ofertas en filas', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo');
    await loaded();
    const before = names();

    await user.click(screen.getByRole('button', { name: 'Vista compacta' }));
    expect(screen.getByRole('button', { name: 'Vista compacta' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(names()).toEqual(before);

    await user.click(screen.getByRole('button', { name: 'Vista cuadrícula' }));
    expect(screen.getByRole('button', { name: 'Vista cuadrícula' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('Catálogo: búsqueda y orden', () => {
  it('busca al dejar de escribir y lo deja en la URL', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar en el catálogo' }), 'x3d');
    await waitFor(() => expect(names()).toEqual(['AMD Ryzen 7 7800X3D']));
    expect(search(router).get('q')).toBe('x3d');
  });

  it('una búsqueda que viene en la URL (barra superior, enlaces) llena el campo y filtra', async () => {
    renderApp('/catalogo?q=ryzen');
    await loaded();
    expect(screen.getByRole('searchbox', { name: 'Buscar en el catálogo' })).toHaveValue('ryzen');
    expect(names().every((name) => /Ryzen/.test(name))).toBe(true);
  });

  it('la búsqueda de la barra superior lleva al catálogo con los resultados', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await user.type(screen.getByRole('combobox', { name: /buscar componentes/i }), 'rtx{Enter}');
    expect(router.state.location.pathname).toBe('/catalogo');
    await waitFor(() => expect(names().every((name) => /RTX/.test(name))).toBe(true));
    expect(names()).toHaveLength(2);
  });

  it('ordena por menor y mayor precio y lo conserva en la URL', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Ordenar resultados' }),
      'price_asc',
    );
    await waitFor(() => expect(prices()[0]).toBe(99000));
    expect(prices()).toEqual([...prices()].sort((a, b) => a - b));
    expect(search(router).get('sort')).toBe('price_asc');

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Ordenar resultados' }),
      'price_desc',
    );
    await waitFor(() => expect(prices()[0]).toBe(3050000));
  });
});

describe('Catálogo: filtros', () => {
  it('filtra por categoría y muestra los atributos técnicos de esa categoría', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();
    expect(screen.getByText(/Elige una categoría para filtrar/)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Procesadores' }));
    await waitFor(() => expect(names()).toHaveLength(5));
    expect(search(router).get('category')).toBe('cpu');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro: Categoría: Procesadores' }),
    ).toBeInTheDocument();

    const socket = screen.getByRole('group', { name: 'Socket de la placa base' });
    await user.click(within(socket).getByRole('button', { name: 'AM5' }));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(names().every((name) => /Ryzen (5 7600|7 7800X3D)/.test(name))).toBe(true);
    expect(within(socket).getByRole('button', { name: 'AM5' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('cambiar de categoría descarta los atributos de la anterior', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu&socket=AM5');
    await waitFor(() => expect(names()).toHaveLength(3));

    await user.click(screen.getByRole('radio', { name: 'Memoria RAM' }));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(search(router).has('socket')).toBe(false);
  });

  it('acepta los enlaces del inicio (?category=)', async () => {
    renderApp('/catalogo?category=gpu');
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(screen.getByRole('radio', { name: 'Tarjetas gráficas' })).toBeChecked();
  });

  it('filtra por rango de precio al salir del campo', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    const min = screen.getByRole('textbox', { name: 'Precio mínimo en pesos colombianos' });
    await user.type(min, '500000');
    expect(min).toHaveValue('500.000');
    await user.tab();

    await waitFor(() => expect(prices().every((price) => price >= 500000)).toBe(true));
    expect(search(router).get('minPrice')).toBe('500000');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro: Precio: Desde $ 500.000' }),
    ).toBeInTheDocument();
  });

  it('al pasar del mínimo al máximo no pierde el foco ni lo escrito (H-005)', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    const field = (name) =>
      screen.getByRole('textbox', { name: `Precio ${name} en pesos colombianos` });
    await user.type(field('mínimo'), '100000');
    await user.tab(); // pasa al máximo sin salir del rango
    await user.keyboard('900');
    await new Promise((resolve) => setTimeout(resolve, 300)); // una pausa corta a mitad de escribir
    expect(field('máximo')).toHaveFocus();
    await user.keyboard('000');
    expect(field('máximo')).toHaveFocus();
    expect(field('máximo')).toHaveValue('900.000');

    await user.tab(); // sale del rango: se aplican los dos
    await waitFor(() => expect(search(router).get('maxPrice')).toBe('900000'));
    expect(search(router).get('minPrice')).toBe('100000');
  });

  it('rechaza un rango de precio invertido sin llamar a la API', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    await user.type(
      screen.getByRole('textbox', { name: 'Precio mínimo en pesos colombianos' }),
      '900000',
    );
    await user.tab(); // aplica el mínimo
    await user.type(
      screen.getByRole('textbox', { name: 'Precio máximo en pesos colombianos' }),
      '100000',
    );
    await user.tab();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El mínimo no puede ser mayor que el máximo.',
    );
    expect(search(router).has('maxPrice')).toBe(false);
  });

  it('filtra por condición y siempre deja una marcada', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    await user.click(screen.getByRole('checkbox', { name: 'Nuevo' }));
    await waitFor(() => expect(names()).toHaveLength(1));
    expect(names()[0]).toMatch(/Kingston HyperX/);
    expect(search(router).get('condition')).toBe('used');

    await user.click(screen.getByRole('checkbox', { name: 'Usado' })); // es la única marcada
    expect(screen.getByRole('checkbox', { name: 'Usado' })).toBeChecked();
    expect(search(router).get('condition')).toBe('used');
  });

  it('filtra por ciudad con las ciudades de las tiendas verificadas', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo');
    await loaded();

    const group = within(await screen.findByRole('radiogroup', { name: 'Ciudad' }));
    expect(group.getAllByRole('radio')).toHaveLength(3); // todas + Cali + Bogotá
    await user.click(group.getByRole('radio', { name: /Bogotá/ }));

    await waitFor(() => expect(search(router).get('city')).toBe('Bogotá'));
    await waitFor(() => expect(results().queryAllByText('TecnoPasarela Cali')).toHaveLength(0));
    expect(results().getAllByText('Unilago Gaming').length).toBeGreaterThan(0);
  });

  it('quita un filtro con su chip y todos con "Limpiar todos los filtros" (la búsqueda se queda)', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?q=ryzen&category=cpu&condition=new');
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Quitar filtro: Condición: Nuevo' }));
    expect(search(router).has('condition')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Limpiar todos los filtros' }));
    expect(search(router).has('category')).toBe(false);
    expect(search(router).get('q')).toBe('ryzen');
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).not.toBeInTheDocument();
  });

  it('los filtros se pueden abrir desde móvil con el botón "Filtros"', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu');
    await loaded();

    await user.click(screen.getByRole('button', { name: 'Filtros (1)' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Filtros de búsqueda' }));
    await user.click(dialog.getByRole('radio', { name: 'Memoria RAM' }));
    await waitFor(() => expect(search(router).get('category')).toBe('ram'));

    await user.click(dialog.getByRole('button', { name: 'Ver resultados' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Catálogo: atributos técnicos', () => {
  const facetGroup = (label) => screen.getByRole('group', { name: label });
  const pick = async (user, group, option) =>
    user.click(within(facetGroup(group)).getByRole('button', { name: option }));

  it('núcleos: "8 o más" deja solo los procesadores que lo cumplen y lo guarda en la URL', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));
    await pick(user, 'Núcleos', '8 o más');
    await waitFor(() => expect(names()).toEqual(['AMD Ryzen 7 7800X3D']));
    expect(search(router).get('minCores')).toBe('8');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro: Núcleos: 8 o más' }),
    ).toBeInTheDocument();
  });

  it('un máximo funciona al revés: "Hasta 65 W" deja fuera al de 120 W', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));
    await pick(user, 'TDP', 'Hasta 65 W');
    await waitFor(() => expect(names()).toHaveLength(4));
    expect(names()).not.toContain('AMD Ryzen 7 7800X3D');
  });

  it('una lista admite varias opciones: memoria DDR4 incluye a los que admiten DDR4 y DDR5', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));
    // Las pestañas plegadas se abren al tocarlas
    await user.click(screen.getByText('Memoria compatible', { selector: 'summary span' }));
    await pick(user, 'Memoria compatible', 'DDR4');
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names().sort()).toEqual(['AMD Ryzen 5 5600', 'Intel Core i5 12400F']);
    await pick(user, 'Memoria compatible', 'DDR5');
    await waitFor(() => expect(names()).toHaveLength(5));
    expect(search(router).getAll('memoryTypes')).toEqual(['DDR4', 'DDR5']);
  });

  it('los sí/no se eligen con dos opciones y volver a tocar la elegida la quita', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));
    await user.click(screen.getByText('Gráficos integrados', { selector: 'summary span' }));
    await pick(user, 'Gráficos integrados', 'Sin gráficos integrados');
    await waitFor(() => expect(search(router).get('hasIntegratedGraphics')).toBe('false'));
    expect(
      within(facetGroup('Gráficos integrados')).getByRole('button', {
        name: 'Sin gráficos integrados',
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await pick(user, 'Gráficos integrados', 'Sin gráficos integrados');
    await waitFor(() => expect(search(router).has('hasIntegratedGraphics')).toBe(false));
  });

  it('los atributos se pueden combinar y cada chip quita solo el suyo', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cpu&socket=AM5&minCores=6&maxTdpW=65');
    await waitFor(() => expect(names()).toHaveLength(2)); // las dos ofertas del Ryzen 5 7600
    await user.click(screen.getByRole('button', { name: 'Quitar filtro: TDP: Hasta 65 W' }));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(
      screen.getByRole('button', { name: 'Quitar filtro: Núcleos: 6 o más' }),
    ).toBeInTheDocument();
  });

  it('GPU: memoria de video de 12 GB o más deja solo la RTX 4070 SUPER', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=gpu');
    await waitFor(() => expect(names()).toHaveLength(2));
    await pick(user, 'Memoria de video', '12 GB o más');
    await waitFor(() => expect(names()).toHaveLength(1));
    expect(names()[0]).toMatch(/4070 SUPER/);
  });

  it('almacenamiento, fuente, gabinete y disipador también tienen sus filtros', async () => {
    const user = userEvent.setup();
    const { router, unmount } = renderApp('/catalogo?category=storage');
    await waitFor(() => expect(names()).toHaveLength(1));
    await pick(user, 'Capacidad', '2 TB o más'); // el SSD de la oferta es de 1 TB
    await waitFor(() => expect(screen.getByText(/No encontramos ofertas/)).toBeInTheDocument());
    expect(search(router).get('minCapacityGb')).toBe('2000');
    unmount();

    renderApp('/catalogo?category=psu&efficiencyRating=80%2B%20Gold&modular=Non-Modular');
    expect(await screen.findByText(/No encontramos ofertas/)).toBeInTheDocument();
  });

  it('gabinete: "Admite tarjeta gráfica de 360 mm o más" deja los que la aceptan', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=case');
    await waitFor(() => expect(names()).toHaveLength(3));
    await pick(user, 'Admite tarjeta gráfica de', '360 mm o más');
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names().some((name) => /NR200P/.test(name))).toBe(false); // admite hasta 330 mm
  });

  it('disipador: solo aire o solo líquida', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cooler');
    await waitFor(() => expect(names()).toHaveLength(2));
    await user.click(screen.getByText('Tipo', { selector: 'summary span' }));
    await pick(user, 'Tipo', 'Líquida');
    await waitFor(() => expect(screen.getByText(/No encontramos ofertas/)).toBeInTheDocument());
  });

  it('las primeras facetas se ven abiertas y las demás se despliegan al tocarlas', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cpu');
    await loaded();
    const details = (label) =>
      screen.getByText(label, { selector: 'summary span' }).closest('details');
    expect(details('Socket de la placa base')).toHaveAttribute('open');
    expect(details('Núcleos')).toHaveAttribute('open');
    expect(details('TDP')).toHaveAttribute('open');
    expect(details('Frecuencia turbo')).not.toHaveAttribute('open');
    await user.click(screen.getByText('Frecuencia turbo', { selector: 'summary span' }));
    expect(details('Frecuencia turbo')).toHaveAttribute('open');
  });

  it('una faceta con algo elegido llega abierta y muestra cuántas opciones hay marcadas', async () => {
    renderApp('/catalogo?category=cpu&minThreads=16&memoryTypes=DDR5');
    await loaded();
    const summary = screen.getByText('Hilos', { selector: 'summary span' });
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(within(summary).getByText('1')).toBeInTheDocument();
    expect(
      within(screen.getByText('Memoria compatible', { selector: 'summary span' })).getByText('1'),
    ).toBeInTheDocument();
  });

  it('cambiar de categoría deja las facetas de la nueva y quita las de la anterior', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?category=cpu&minCores=8');
    await waitFor(() => expect(names()).toHaveLength(1));
    await user.click(screen.getByRole('radio', { name: 'Tarjetas gráficas' }));
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(search(router).has('minCores')).toBe(false);
    expect(screen.queryByRole('group', { name: 'Núcleos' })).not.toBeInTheDocument();
    expect(facetGroup('Memoria de video')).toBeInTheDocument();
  });
});

describe('Catálogo: estados', () => {
  it('sin resultados explica qué hacer y "Quitar todos los filtros" limpia también la búsqueda', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/catalogo?q=zzzz');
    expect(
      await screen.findByRole('heading', { name: 'No encontramos ofertas con estos filtros' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quitar todos los filtros' }));
    expect(search(router).has('q')).toBe(false);
    expect(await loaded()).not.toHaveLength(0);
  });

  it('muestra el error de conexión con reintento', async () => {
    server.use(http.get('*/api/v1/offers', () => HttpResponse.error()));
    const user = userEvent.setup();
    renderApp('/catalogo');
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa tu conexión');

    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await loaded()).toHaveLength(12);
  });

  it('mientras cargan muestra marcadores de posición', () => {
    renderApp('/catalogo');
    expect(screen.getByRole('status', { name: 'Cargando ofertas' })).toBeInTheDocument();
  });
});

describe('Catálogo: Al ensamble (HU-11)', () => {
  it('agrega la pieza al armador, avisa con un enlace y la tarjeta pasa a "En tu armado"', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));

    const [first] = results().getAllByRole('button', {
      name: 'Al ensamble: AMD Ryzen 5 7600',
    });
    await user.click(first);

    expect(useBuildStore.getState().parts.cpu.component.displayName).toBe('AMD Ryzen 5 7600');
    expect(screen.getByText('AMD Ryzen 5 7600 se agregó a tu armado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver armador' })).toHaveAttribute('href', '/armador');
    expect(results().getAllByText('En tu armado')).toHaveLength(1);
  });

  it('cambiar por otra pieza de la misma categoría la reemplaza y lo avisa', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=cpu');
    await waitFor(() => expect(names()).toHaveLength(5));

    await user.click(
      results().getAllByRole('button', { name: 'Al ensamble: AMD Ryzen 5 7600' })[0],
    );
    await user.click(
      results().getByRole('button', { name: 'Reemplazar en el armado por AMD Ryzen 7 7800X3D' }),
    );

    expect(useBuildStore.getState().parts.cpu.component.displayName).toBe('AMD Ryzen 7 7800X3D');
    expect(
      screen.getByText('AMD Ryzen 7 7800X3D reemplazó a AMD Ryzen 5 7600 en tu armado.'),
    ).toBeInTheDocument();
  });

  it('el aviso se puede cerrar', async () => {
    const user = userEvent.setup();
    renderApp('/catalogo?category=ram');
    await waitFor(() => expect(names()).toHaveLength(3));

    await user.click(results().getAllByRole('button', { name: /^Al ensamble:/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('link', { name: 'Ver armador' })).not.toBeInTheDocument();
  });

  it('una pieza que ya estaba en el armado aparece marcada al abrir el catálogo', async () => {
    renderApp('/catalogo?category=gpu');
    await waitFor(() => expect(names()).toHaveLength(2));
    const { findOffer } = await import('../../mocks/data.js');
    useBuildStore.setState({ parts: { gpu: findOffer('RTX 4070 SUPER') } });
    expect(await results().findAllByText('En tu armado')).toHaveLength(1);
  });
});

describe('Catálogo: ubicaciones que no cargan (H-017)', () => {
  it('ofrece "Reintentar" y la lista aparece al volver la red', async () => {
    let fail = true;
    server.use(
      http.get('*/api/v1/stores', () =>
        fail
          ? HttpResponse.json(
              { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
              { status: 500 },
            )
          : undefined,
      ),
    );
    renderApp('/catalogo');
    const message = await screen.findByText('No pudimos cargar las ubicaciones.');
    expect(message).toHaveAttribute('role', 'alert');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('radiogroup', { name: 'Ciudad' })).toBeInTheDocument();
    expect(screen.queryByText('No pudimos cargar las ubicaciones.')).not.toBeInTheDocument();
  });
});

describe('Catálogo: accesibilidad (H-026, H-030, H-031)', () => {
  it('los títulos no se saltan niveles: las tarjetas van bajo un h2 "Ofertas"', async () => {
    renderApp('/catalogo');
    await screen.findAllByRole('article');
    expect(screen.getByRole('heading', { level: 2, name: 'Ofertas' })).toBeInTheDocument();
    expect(headingSkips(document.body)).toEqual([]);
  });

  it('los dos buscadores (el de la barra y el de la página) tienen nombres distintos', async () => {
    renderApp('/catalogo');
    await screen.findAllByRole('article');
    expect(screen.getAllByRole('search')).toHaveLength(2);
    expect(duplicateLandmarks(document.body, '[role="search"]')).toEqual([]);
    expect(screen.getByRole('search', { name: 'Buscar en PcBuilder' })).toBeInTheDocument();
  });

  it('ningún botón o enlace tiene un nombre accesible que no contenga su texto visible', async () => {
    renderApp('/catalogo');
    await screen.findAllByRole('article');
    expect(nameMismatches(document.body)).toEqual([]);
  });
});
