import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findOffer } from '../../mocks/data.js';
import { renderWithProviders } from '../../test/utils.jsx';
import OfferCard, { OfferCardSkeleton } from './OfferCard.jsx';

const ryzen = findOffer('AMD Ryzen 5 7600', 'TecnoPasarela Cali');
const usedRam = findOffer('Kingston HyperX');

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.sendBeacon;
});

describe('OfferCard', () => {
  it('muestra nombre, datos técnicos, tienda y precio en COP', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    expect(screen.getByRole('heading', { name: 'AMD Ryzen 5 7600' })).toBeInTheDocument();
    expect(screen.getByText('AM5 • 3.8/5.1 GHz • 6 núcleos')).toBeInTheDocument();
    expect(screen.getByText('TecnoPasarela Cali')).toBeInTheDocument();
    expect(screen.getByText('Cali • C.C. Pasarela')).toBeInTheDocument();
    expect(screen.getByText('$ 849.000 COP')).toBeInTheDocument();
    expect(screen.getByText('Nuevo')).toBeInTheDocument();
  });

  it('lleva a la ficha técnica del componente', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    expect(screen.getByRole('link', { name: 'AMD Ryzen 5 7600' })).toHaveAttribute(
      'href',
      `/producto/${ryzen.component.id}`,
    );
  });

  it('distingue la condición usada', () => {
    renderWithProviders(<OfferCard offer={usedRam} />);
    expect(screen.getByText('Usado')).toBeInTheDocument();
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument();
  });

  it('sin foto muestra el icono de la categoría; con foto, la imagen', () => {
    const { container, unmount } = renderWithProviders(<OfferCard offer={ryzen} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    unmount();

    const withPhoto = { ...ryzen, coverImageUrl: 'https://example.test/cpu.png' };
    const view = renderWithProviders(<OfferCard offer={withPhoto} />);
    expect(view.container.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.test/cpu.png',
    );
  });

  it('el botón de WhatsApp abre el chat de la tienda con el producto y el precio', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    const link = screen.getByRole('link', { name: 'Contactar por WhatsApp' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));

    const url = new URL(link.getAttribute('href'));
    expect(url.pathname).toBe('/573000000001');
    expect(url.searchParams.get('text')).toContain('AMD Ryzen 5 7600 a 849.000 COP');
  });

  it('registra el clic a WhatsApp con sendBeacon', async () => {
    navigator.sendBeacon = vi.fn(() => true);
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    renderWithProviders(<OfferCard offer={ryzen} />);

    await userEvent.click(screen.getByRole('link', { name: 'Contactar por WhatsApp' }));

    expect(navigator.sendBeacon).toHaveBeenCalledTimes(1);
    const [url, body] = navigator.sendBeacon.mock.calls[0];
    expect(url).toBe('/api/v1/events');
    expect(JSON.parse(await body.text())).toEqual({
      offerId: ryzen.offerId,
      type: 'whatsapp_click',
    });
  });

  it('sin número válido deshabilita el botón de WhatsApp', () => {
    const noPhone = { ...ryzen, store: { ...ryzen.store, whatsappE164: null } };
    renderWithProviders(<OfferCard offer={noPhone} />);
    expect(screen.queryByRole('link', { name: 'Contactar por WhatsApp' })).not.toBeInTheDocument();
    expect(
      screen.getByText('WhatsApp no disponible').closest('[aria-disabled="true"]'),
    ).not.toBeNull();
  });

  it('un dato desconocido no se muestra como cero', () => {
    const unknown = {
      ...ryzen,
      component: {
        ...ryzen.component,
        specs: { ...ryzen.component.specs, baseClockGhz: null, cores: null },
      },
    };
    renderWithProviders(<OfferCard offer={unknown} />);
    expect(screen.getByText('AM5')).toBeInTheDocument();
  });
});

describe('OfferCard: estructura y diseño', () => {
  const longName = {
    ...ryzen,
    component: {
      ...ryzen.component,
      displayName:
        'NZXT H510 Elite ATX Mid Tower Black with Tempered Glass Side Panel and Front I/O: USB 3.2 Gen 2 Type-C, USB 3.2 Gen 1 Type-A',
    },
  };

  it('el título largo se corta en 2 líneas y el nombre completo queda en el enlace', () => {
    renderWithProviders(<OfferCard offer={longName} />);
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.className).toContain('line-clamp-2');
    expect(within(heading).getByRole('link')).toHaveAttribute(
      'title',
      longName.component.displayName,
    );
  });

  it('la foto va arriba, grande (4:3), y los datos debajo, en cualquier ancho', () => {
    const { container } = renderWithProviders(<OfferCard offer={ryzen} />);
    const article = screen.getByRole('article');
    expect(article.className).toContain('flex-col');
    expect(article.className).not.toContain('flex-row');
    const photo = container.querySelector('article > div');
    expect(photo.className).toContain('aspect-4/3');
    expect(photo.className).toContain('w-full');
    // el título va después de la foto
    expect(photo.compareDocumentPosition(screen.getByRole('heading', { level: 3 }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('el precio y los botones van abajo y la garantía debajo del precio', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    const price = screen.getByText('$ 849.000 COP');
    expect(price.textContent).toBe('Precio $ 849.000 COP');
    expect(screen.getByText('Garantía 12 meses')).toBeInTheDocument();
    const column = price.closest('div[class*="mt-auto"]');
    expect(column).not.toBeNull();
    expect(
      within(column).getByRole('link', { name: 'Contactar por WhatsApp' }),
    ).toBeInTheDocument();
  });

  it('sin acciones ofrece solo "Contactar por WhatsApp"', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    expect(screen.getByRole('link', { name: 'Contactar por WhatsApp' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('con acciones y favorito los muestra, y WhatsApp pasa a su versión compacta', () => {
    renderWithProviders(
      <OfferCard
        offer={ryzen}
        favorite={<button type="button">Corazón</button>}
        actions={<button type="button">Al ensamble</button>}
      />,
    );
    expect(screen.getByRole('button', { name: 'Corazón' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Al ensamble' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Contactar por WhatsApp' })).not.toBeInTheDocument();
  });

  it('las etiquetas técnicas van en una lista', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    const list = screen.getByRole('list', { name: 'Datos técnicos' });
    expect(within(list).getByText('TDP 65 W')).toBeInTheDocument();
  });

  it('con foto, el marco es blanco; sin foto, el recuadro oscuro con el icono', () => {
    const { container, unmount } = renderWithProviders(<OfferCard offer={ryzen} />);
    const frame = () => container.querySelector('article > div');
    expect(frame()).not.toHaveClass('bg-white');
    expect(frame().className).toContain('bg-surface-container-low');
    unmount();

    const withPhoto = { ...ryzen, coverImageUrl: 'https://example.test/cpu.png' };
    const view = renderWithProviders(<OfferCard offer={withPhoto} />);
    expect(view.container.querySelector('article > div')).toHaveClass('bg-white');
  });

  it('el marcador de carga reserva la foto 4:3 y no se anuncia', () => {
    const { container } = renderWithProviders(<OfferCardSkeleton />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild.firstElementChild.className).toContain('aspect-4/3');
  });
});

describe('OfferCard: cantidad de fotos y logo de la tienda', () => {
  const withPhotos = (imagesCount, cover = 'https://example.test/a.jpg') => ({
    ...ryzen,
    coverImageUrl: cover,
    imagesCount,
  });

  it('con varias fotos muestra cuántas hay sobre la foto', () => {
    renderWithProviders(<OfferCard offer={withPhotos(4)} />);
    const badge = screen.getByTitle('Esta oferta tiene 4 fotos');
    expect(badge).toHaveTextContent('4');
    expect(badge).toHaveTextContent('fotos');
  });

  it('con una sola foto, sin foto o sin el dato no muestra nada', () => {
    const cases = [
      withPhotos(1),
      withPhotos(0, null),
      { ...ryzen, coverImageUrl: 'https://example.test/a.jpg' },
      // Sin portada no hay dónde poner la etiqueta, aunque el contador diga que hay fotos
      withPhotos(3, null),
    ];
    for (const offer of cases) {
      const { unmount } = renderWithProviders(<OfferCard offer={offer} />);
      expect(screen.queryByTitle(/Esta oferta tiene/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('con logo muestra el logo de la tienda junto a su nombre', () => {
    const offer = { ...ryzen, store: { ...ryzen.store, logoUrl: 'https://example.test/logo.png' } };
    const { container } = renderWithProviders(<OfferCard offer={offer} />);
    const logo = container.querySelector('img[src="https://example.test/logo.png"]');
    expect(logo).not.toBeNull();
    expect(logo.closest('p')).toHaveTextContent('TecnoPasarela Cali');
  });

  it('sin logo conserva el icono de tienda', () => {
    const { container } = renderWithProviders(<OfferCard offer={ryzen} />);
    expect(container.querySelector('img[src*="logo"]')).toBeNull();
    expect(screen.getByText('TecnoPasarela Cali').previousElementSibling).not.toBeNull();
  });
});

describe('OfferCard: la tienda lleva a su perfil', () => {
  it('el nombre de la tienda es un enlace al perfil, distinto del enlace a la ficha', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    const store = screen.getByRole('link', { name: 'TecnoPasarela Cali' });
    expect(store).toHaveAttribute('href', `/tiendas/${ryzen.store.id}`);
    expect(screen.getByRole('link', { name: 'AMD Ryzen 5 7600' })).toHaveAttribute(
      'href',
      `/producto/${ryzen.component.id}`,
    );
  });

  it('el enlace de la tienda queda por encima del enlace extendido de la tarjeta', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    expect(screen.getByRole('link', { name: 'TecnoPasarela Cali' }).className).toContain('z-10');
  });
});

describe('OfferCard: zona táctil del enlace de la tienda (H-016)', () => {
  it('el nombre de la tienda tiene una zona táctil mayor que su texto', () => {
    renderWithProviders(<OfferCard offer={ryzen} />);
    expect(screen.getByRole('link', { name: 'TecnoPasarela Cali' })).toHaveClass(
      'py-2.5',
      '-my-2.5',
    );
  });
});
