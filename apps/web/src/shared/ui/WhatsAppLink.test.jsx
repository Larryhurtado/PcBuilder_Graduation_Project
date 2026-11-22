import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import WhatsAppLink from './WhatsAppLink.jsx';

const offer = (store) => ({
  offerId: 'a0000000-0000-4000-8000-000000000001',
  priceCop: 849000,
  component: { displayName: 'AMD Ryzen 5 7600' },
  store: { whatsappE164: '+573000000001', ...store },
});
const text = () =>
  decodeURIComponent(screen.getByRole('link').getAttribute('href').split('text=')[1]);

describe('WhatsAppLink', () => {
  it('sin plantilla usa el mensaje estándar', () => {
    render(<WhatsAppLink offer={offer({})} />);
    expect(text()).toMatch(/^Hola, vi tu publicación de AMD Ryzen 5 7600/);
  });

  it('con la plantilla de la tienda usa su mensaje', () => {
    render(
      <WhatsAppLink offer={offer({ whatsappTemplate: 'Me interesa {producto} ({precio})' })} />,
    );
    expect(text()).toBe('Me interesa AMD Ryzen 5 7600 (849.000 COP)');
  });

  it('sin número válido se muestra deshabilitado', () => {
    render(<WhatsAppLink offer={offer({ whatsappE164: null })} />);
    expect(screen.getByRole('link')).toHaveAttribute('aria-disabled', 'true');
  });
});
