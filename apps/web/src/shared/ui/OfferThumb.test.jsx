import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import OfferThumb from './OfferThumb.jsx';

const component = { category: 'cpu' };
const html = () => document.body.innerHTML;

describe('OfferThumb', () => {
  it('muestra la portada de un listado', () => {
    const { container } = render(
      <OfferThumb offer={{ coverImageUrl: 'https://x.test/a.jpg', component }} />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x.test/a.jpg');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('en las ofertas del vendedor usa la foto de menor posición', () => {
    const { container } = render(
      <OfferThumb
        offer={{
          images: [
            { url: '/storage/b.png', position: 2 },
            { url: '/storage/a.png', position: 0 },
          ],
          component,
        }}
      />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/storage/a.png');
  });

  it('sin foto muestra el icono de la categoría y ninguna imagen', () => {
    const { container } = render(<OfferThumb offer={{ coverImageUrl: null, component }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('una lista de fotos vacía cuenta como sin foto', () => {
    const { container } = render(<OfferThumb offer={{ images: [], component }} />);
    expect(container.querySelector('img')).toBeNull();
  });

  it('la foto es decorativa y el tamaño lo pone quien la usa', () => {
    const { container } = render(
      <OfferThumb offer={{ coverImageUrl: '/a.jpg', component }} className="h-16 w-16" />,
    );
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    expect(container.firstChild).toHaveClass('h-16', 'w-16');
    expect(screen.queryByRole('img')).toBeNull();
    expect(html()).toContain('bg-white');
  });
});
