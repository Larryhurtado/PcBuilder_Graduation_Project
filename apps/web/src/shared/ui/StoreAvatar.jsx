import { initials } from '../lib/format.js';

/**
 * Logo de una tienda en un recuadro; sin logo muestra sus iniciales. El tamaño, la forma y el color
 * de las iniciales los pone quien lo usa con `className` (por ejemplo `h-12 w-12 rounded-xl`).
 * El logo va sobre marco blanco, como las fotos de producto.
 * @param {{ name: string, logoUrl?: string | null, className?: string }} props
 */
export default function StoreAvatar({ name, logoUrl = null, className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center overflow-hidden ${
        logoUrl ? 'bg-white p-1' : 'bg-surface text-label-md text-primary'
      } ${className}`}
    >
      {logoUrl ? (
        <img src={logoUrl} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : (
        initials(name)
      )}
    </span>
  );
}
