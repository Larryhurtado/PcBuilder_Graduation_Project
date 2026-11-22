import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StoreAvatar from './StoreAvatar.jsx';

describe('StoreAvatar', () => {
  it('con logo muestra la imagen sobre marco blanco y sin iniciales', () => {
    const { container } = render(
      <StoreAvatar name="TecnoPasarela Cali" logoUrl="/storage/logo.png" className="h-12 w-12" />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/storage/logo.png');
    expect(container.firstChild).toHaveClass('bg-white', 'h-12', 'w-12');
    expect(container.textContent).toBe('');
  });

  it('sin logo muestra las iniciales y ninguna imagen', () => {
    const { container } = render(<StoreAvatar name="TecnoPasarela Cali" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('TC');
  });

  it('es decorativo: el nombre ya aparece al lado', () => {
    const { container } = render(<StoreAvatar name="Tecno" logoUrl="/a.png" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });
});
