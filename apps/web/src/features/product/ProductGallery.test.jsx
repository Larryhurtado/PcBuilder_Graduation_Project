import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { findOffer, offers } from '../../mocks/data.js';
import { renderApp } from '../../test/utils.jsx';

const ryzen = findOffer('AMD Ryzen 5 7600').component;
const [cheap, dear] = offers
  .filter((offer) => offer.component.id === ryzen.id)
  .sort((a, b) => a.priceCop - b.priceCop);

/** Deja una oferta simulada con esas fotos (la primera es la portada); se restaura al terminar. */
const restore = [];
afterEach(() => {
  while (restore.length) restore.pop()();
});
const withPhotos = (offer, names) => {
  const before = { images: offer.images, cover: offer.coverImageUrl };
  offer.images = names.map((name, index) => ({
    url: `https://example.test/${name}.jpg`,
    position: index + 1,
    altText: null,
  }));
  offer.coverImageUrl = offer.images[0]?.url ?? null;
  restore.push(() => {
    if (before.images === undefined) delete offer.images;
    else offer.images = before.images;
    offer.coverImageUrl = before.cover;
  });
};

const open = async () => {
  const utils = renderApp(`/producto/${ryzen.id}`);
  await screen.findByRole('heading', { level: 1, name: ryzen.displayName });
  return { ...utils, user: userEvent.setup() };
};
const gallery = () => screen.getByRole('group', { name: `Fotos de ${ryzen.displayName}` });
const counter = () => within(gallery()).getByText(/^Foto \d+ de \d+$/);
const shown = () => within(gallery()).getByAltText(/foto \d+$/);

describe('Ficha: galería de fotos', () => {
  it('muestra las fotos de la oferta más barata, con miniaturas y contador', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    withPhotos(dear, ['x']);
    await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    expect(shown()).toHaveAttribute('src', 'https://example.test/a.jpg');
    expect(counter()).toHaveTextContent('Foto 1 de 3');
    expect(within(gallery()).getByText(`Fotos de ${cheap.store.name}`)).toBeInTheDocument();
  });

  it('las flechas pasan de foto y dan la vuelta al final', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(within(gallery()).getByRole('button', { name: 'Foto siguiente' }));
    expect(shown()).toHaveAttribute('src', 'https://example.test/b.jpg');
    await user.click(within(gallery()).getByRole('button', { name: 'Foto siguiente' }));
    await user.click(within(gallery()).getByRole('button', { name: 'Foto siguiente' }));
    expect(counter()).toHaveTextContent('Foto 1 de 3');
    await user.click(within(gallery()).getByRole('button', { name: 'Foto anterior' }));
    expect(counter()).toHaveTextContent('Foto 3 de 3');
  });

  it('las teclas ← y → también pasan de foto', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(within(gallery()).getByRole('button', { name: 'Foto siguiente' }));
    await user.keyboard('{ArrowRight}');
    expect(counter()).toHaveTextContent('Foto 3 de 3');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(counter()).toHaveTextContent('Foto 1 de 3');
  });

  it('una miniatura salta a esa foto y queda marcada como la actual', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(within(gallery()).getByRole('button', { name: 'Ver foto 3 de 3' }));
    expect(shown()).toHaveAttribute('src', 'https://example.test/c.jpg');
    expect(within(gallery()).getByRole('button', { name: 'Ver foto 3 de 3' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(gallery()).getByRole('button', { name: 'Ver foto 1 de 3' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('deslizar el dedo pasa de foto', async () => {
    withPhotos(cheap, ['a', 'b']);
    await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(2));
    const frame = shown().closest('div.relative');
    fireEvent.touchStart(frame, { touches: [{ clientX: 240 }] });
    fireEvent.touchEnd(frame, { changedTouches: [{ clientX: 120 }] });
    expect(counter()).toHaveTextContent('Foto 2 de 2');
    fireEvent.touchStart(frame, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(frame, { changedTouches: [{ clientX: 110 }] }); // un roce no cuenta
    expect(counter()).toHaveTextContent('Foto 2 de 2');
    fireEvent.touchStart(frame, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(frame, { changedTouches: [{ clientX: 220 }] });
    expect(counter()).toHaveTextContent('Foto 1 de 2');
  });

  it('con una sola foto no hay flechas ni miniaturas', async () => {
    withPhotos(cheap, ['solo']);
    await open();
    await waitFor(() => expect(shown()).toHaveAttribute('src', 'https://example.test/solo.jpg'));
    expect(within(gallery()).queryByRole('button', { name: 'Foto siguiente' })).toBeNull();
    expect(within(gallery()).queryByRole('list')).toBeNull();
  });

  it('elegir otra oferta cambia las fotos a las de esa tienda y lo dice', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    withPhotos(dear, ['x', 'y']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    );
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(2));
    expect(shown()).toHaveAttribute('src', 'https://example.test/x.jpg');
    expect(within(gallery()).getByText(`Fotos de ${dear.store.name}`)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', {
        name: new RegExp(`ver las fotos de ${cheap.store.name}$`, 'i'),
      }),
    ).toHaveAttribute('aria-pressed', 'false');
    // volver a la primera oferta vuelve a su primera foto
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`ver las fotos de ${cheap.store.name}$`, 'i'),
      }),
    );
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    expect(counter()).toHaveTextContent('Foto 1 de 3');
  });

  it('una oferta sin fotos muestra el icono y avisa que esa tienda no subió fotos', async () => {
    withPhotos(cheap, ['a', 'b']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(2));
    await user.click(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    );
    expect(await screen.findByText(`${dear.store.name} no subió fotos.`)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /^Fotos de/ })).toBeNull();
  });

  it('sin fotos en ninguna oferta no hay galería, solo el icono de la categoría', async () => {
    await open();
    expect(screen.queryByRole('group', { name: /^Fotos de/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ampliar foto/ })).toBeNull();
  });

  it('cada oferta con foto muestra su miniatura en la lista de tiendas', async () => {
    withPhotos(cheap, ['a']);
    await open();
    const offersList = await screen.findByRole('region', { name: /Ofertas verificadas/ });
    const buttons = within(offersList).getAllByRole('button', { name: /ver las fotos de/i });
    expect(buttons).toHaveLength(2);
    expect(buttons[0].querySelector('img')).toHaveAttribute('src', 'https://example.test/a.jpg');
    expect(buttons[1].querySelector('img')).toBeNull(); // la otra tienda no tiene foto
  });
});

describe('Ficha: ampliar la foto', () => {
  const viewer = () => screen.getByRole('dialog', { name: new RegExp(ryzen.displayName) });

  it('al tocar la foto se abre el visor con esa foto en grande', async () => {
    withPhotos(cheap, ['a', 'b']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(2));
    await user.click(within(gallery()).getByRole('button', { name: 'Ampliar foto 1 de 2' }));
    expect(within(viewer()).getByAltText(/foto 1$/)).toHaveAttribute(
      'src',
      'https://example.test/a.jpg',
    );
    expect(within(viewer()).getByText('Foto 1 de 2')).toBeInTheDocument();
  });

  it('en el visor se pasa de foto con las flechas, las miniaturas y el teclado', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(within(gallery()).getByRole('button', { name: 'Ampliar foto 1 de 3' }));
    const box = within(viewer());
    await user.click(box.getByRole('button', { name: 'Foto siguiente' }));
    expect(box.getByText('Foto 2 de 3')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(box.getByText('Foto 3 de 3')).toBeInTheDocument();
    await user.click(box.getByRole('button', { name: 'Ver foto 1 de 3' }));
    expect(box.getByText('Foto 1 de 3')).toBeInTheDocument();
  });

  it('la foto que se ve en el visor es la misma que queda en la galería al cerrarlo', async () => {
    withPhotos(cheap, ['a', 'b', 'c']);
    const { user } = await open();
    await waitFor(() => expect(within(gallery()).getAllByRole('listitem')).toHaveLength(3));
    await user.click(within(gallery()).getByRole('button', { name: 'Ampliar foto 1 de 3' }));
    await user.click(within(viewer()).getByRole('button', { name: 'Foto siguiente' }));
    await user.click(within(viewer()).getByRole('button', { name: 'Cerrar fotos' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(counter()).toHaveTextContent('Foto 2 de 3');
  });

  it('con una sola foto el visor no ofrece flechas ni miniaturas', async () => {
    withPhotos(cheap, ['solo']);
    const { user } = await open();
    await waitFor(() => expect(shown()).toHaveAttribute('src', 'https://example.test/solo.jpg'));
    await user.click(within(gallery()).getByRole('button', { name: 'Ampliar foto 1 de 1' }));
    expect(within(viewer()).queryByRole('button', { name: 'Foto siguiente' })).toBeNull();
    expect(within(viewer()).queryByRole('list')).toBeNull();
  });
});

describe('Ficha: notas del vendedor', () => {
  const withNote = (offer, text) => {
    const before = offer.description;
    offer.description = text;
    restore.push(() => {
      if (before === undefined) delete offer.description;
      else offer.description = before;
    });
  };

  it('muestra las notas de la oferta elegida y cambian al elegir otra tienda', async () => {
    withNote(cheap, 'Caja sellada\nIncluye cooler');
    withNote(dear, 'Garantía directa con la tienda');
    const { user } = await open();
    const notes = await screen.findByRole('region', { name: 'Notas del vendedor' });
    expect(within(notes).getByText(`Notas de ${cheap.store.name}`)).toBeInTheDocument();
    expect(notes).toHaveTextContent('Caja sellada');
    expect(notes).toHaveTextContent('Incluye cooler');
    await user.click(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    );
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Notas del vendedor' })).toHaveTextContent(
        'Garantía directa con la tienda',
      ),
    );
  });

  it('una oferta sin notas no deja ningún bloque vacío', async () => {
    withNote(cheap, 'Solo la barata tiene notas');
    const { user } = await open();
    await screen.findByRole('region', { name: 'Notas del vendedor' });
    await user.click(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Notas del vendedor' })).toBeNull(),
    );
  });

  it('sin notas en ninguna oferta no aparece la sección', async () => {
    await open();
    expect(screen.queryByRole('region', { name: 'Notas del vendedor' })).toBeNull();
  });
});

describe('Ficha: logo de la tienda en la lista de ofertas', () => {
  it('la tienda con logo lo muestra y la que no, sus iniciales', async () => {
    const before = cheap.store.logoUrl;
    cheap.store.logoUrl = 'https://example.test/logo-barata.png';
    restore.push(() => {
      cheap.store.logoUrl = before;
    });
    await open();
    const list = await screen.findByRole('region', { name: /Ofertas verificadas/ });
    const buttons = within(list).getAllByRole('button', { name: /ver las fotos de/i });
    const mine = buttons.find((button) =>
      button.getAttribute('aria-label').includes(cheap.store.name),
    );
    const other = buttons.find((button) =>
      button.getAttribute('aria-label').includes(dear.store.name),
    );
    expect(mine.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.test/logo-barata.png',
    );
    expect(other.querySelector('img')).toBeNull();
    expect(other.textContent.trim().length).toBeGreaterThan(0);
  });
});

describe('Ficha: enlaces a la tienda', () => {
  it('el nombre de cada tienda y "Ver tienda" llevan a su perfil', async () => {
    await open();
    const list = await screen.findByRole('region', { name: /Ofertas verificadas/ });
    for (const offer of [cheap, dear]) {
      const name = within(list).getByRole('link', { name: offer.store.name });
      expect(name).toHaveAttribute('href', `/tiendas/${offer.store.id}`);
      const more = within(list).getByRole('link', { name: `Ver tienda: ${offer.store.name}` });
      expect(more).toHaveAttribute('href', `/tiendas/${offer.store.id}`);
      expect(more).toHaveTextContent('Ver tienda');
    }
  });

  it('tocar el nombre de la tienda abre su perfil', async () => {
    const { user, router } = await open();
    const list = await screen.findByRole('region', { name: /Ofertas verificadas/ });
    await user.click(within(list).getByRole('link', { name: cheap.store.name }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tiendas/${cheap.store.id}`));
  });

  it('elegir las fotos de una tienda no cambia de página', async () => {
    const { user, router } = await open();
    await user.click(
      screen.getByRole('button', { name: new RegExp(`ver las fotos de ${dear.store.name}$`, 'i') }),
    );
    expect(router.state.location.pathname).toBe(`/producto/${ryzen.id}`);
  });
});
