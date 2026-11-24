import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';
import { card } from './kpi.jsx';

describe('Tarjetas del portal en celular (H-013)', () => {
  it('la tarjeta compartida puede encogerse dentro de una rejilla (min-w-0)', () => {
    // Sin esto, un nombre largo ensancha la tarjeta y toda la página se desplaza hacia los lados
    expect(card.split(' ')).toContain('min-w-0');
    render(<section className={card}>contenido</section>);
    expect(screen.getByText('contenido')).toHaveClass('min-w-0');
  });

  it('un producto con nombre largo se recorta en "Productos con más clics"', async () => {
    const longName =
      'NZXT H510 Elite ATX Mid Tower Black with Tempered Glass Side Panel and Front I/O: USB 3.2 Gen 2 Type-C, USB 3.2 Gen 1 Type-A';
    server.use(
      http.get('*/api/v1/seller/analytics/top-offers', () =>
        HttpResponse.json({
          items: [
            {
              offerId: 'a0000000-0000-4000-8000-000000000001',
              views: 40,
              whatsappClicks: 3,
              displayName: longName,
              category: 'case',
              priceCop: 859999,
              status: 'active',
            },
          ],
        }),
      ),
    );
    signInMock(demoUsers[1]);
    renderApp('/vendedor/metricas');
    const name = await screen.findByText(longName);
    expect(name).toHaveClass('truncate');
    expect(name.closest('section')).toHaveClass('min-w-0');
    expect(name.closest('li')).toBeInTheDocument();
    expect(name.parentElement).toHaveClass('min-w-0');
  });
});
