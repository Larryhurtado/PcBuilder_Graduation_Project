import CategoryIcon from './CategoryIcon.jsx';

/**
 * Foto de portada de una oferta, en miniatura. Las ofertas de los listados traen `coverImageUrl`;
 * las del portal del vendedor traen `images` (la primera es la portada). Sin foto muestra el icono
 * de su categoría. El color del icono lo pone quien la usa con `className` (por ejemplo
 * `text-outline`); la foto va sobre un marco blanco, como en el resto del sitio.
 * @param {{ offer: { coverImageUrl?: string | null, images?: { url: string }[], component: { category: string } }, className?: string, iconClassName?: string }} props
 */
export default function OfferThumb({ offer, className = 'h-12 w-12', iconClassName = 'h-6 w-6' }) {
  // La portada es la foto de menor posición
  const first = offer.images?.length
    ? [...offer.images].sort((x, y) => (x.position ?? 0) - (y.position ?? 0))[0]
    : null;
  const src = offer.coverImageUrl ?? first?.url ?? null;
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${
        src ? 'bg-white p-1' : 'bg-surface'
      } ${className}`}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : (
        <CategoryIcon category={offer.component.category} className={iconClassName} />
      )}
    </span>
  );
}
