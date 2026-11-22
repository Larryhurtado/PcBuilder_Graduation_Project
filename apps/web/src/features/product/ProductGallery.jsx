import { useMemo, useRef, useState } from 'react';
import Icon from '../../shared/ui/Icon.jsx';
import OfferImage from '../../shared/ui/OfferImage.jsx';
import PhotoThumbs from './PhotoThumbs.jsx';
import PhotoViewer from './PhotoViewer.jsx';
import { useOfferDetail } from './queries.js';

const arrow =
  'absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface-container/90 text-on-surface transition-colors hover:bg-surface-container-high motion-reduce:transition-none';

/** Cuánto hay que deslizar el dedo para pasar de foto. */
const SWIPE_PX = 40;

/**
 * Galería de fotos de la oferta elegida en la ficha: la foto grande (con flechas, contador, teclado
 * y deslizar con el dedo), las miniaturas y, al tocar la foto, el visor ampliado. Empieza con la
 * portada que ya trae el listado y completa con todas las fotos al llegar el detalle de la oferta.
 * Sin fotos muestra el icono de la categoría. Para cambiar de oferta el padre le cambia la `key`.
 * @param {{ offer?: any, component: { category: string, displayName: string }, showStore?: boolean }} props
 */
export default function ProductGallery({ offer, component, showStore = false }) {
  const detail = useOfferDetail(offer?.offerId);
  const [index, setIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const touchStart = useRef(null);

  const cover = offer?.coverImageUrl ?? null;
  const images = useMemo(() => {
    const all = [...(detail.data?.images ?? [])].sort((a, b) => a.position - b.position);
    if (all.length > 0) return all;
    return cover ? [{ url: cover, position: 0, altText: null }] : [];
  }, [detail.data, cover]);

  const count = images.length;
  if (count === 0) {
    return (
      <div className="space-y-space-xs">
        <OfferImage
          offer={{ coverImageUrl: null, component }}
          className="aspect-4/3 w-full"
          iconClassName="h-24 w-24"
        />
        {showStore && offer && (
          <p className="text-body-sm text-outline">{offer.store.name} no subió fotos.</p>
        )}
      </div>
    );
  }

  const current = Math.min(index, count - 1);
  const go = (delta) => setIndex((current + delta + count) % count);
  const name = component.displayName;
  const image = images[current];

  const handleKeyDown = (event) => {
    if (count < 2) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(1);
    }
  };
  const handleTouchEnd = (event) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (start === null || count < 2) return;
    const delta = event.changedTouches[0].clientX - start;
    if (Math.abs(delta) >= SWIPE_PX) go(delta < 0 ? 1 : -1);
  };

  return (
    <div
      role="group"
      aria-roledescription="galería de fotos"
      aria-label={`Fotos de ${name}`}
      onKeyDown={handleKeyDown}
      className="space-y-space-sm"
    >
      <div
        className="relative aspect-4/3 w-full overflow-hidden rounded-xl bg-white p-2"
        onTouchStart={(event) => {
          touchStart.current = event.touches[0].clientX;
        }}
        onTouchEnd={handleTouchEnd}
      >
        <button
          type="button"
          onClick={() => setViewerOpen(true)}
          aria-label={`Ampliar foto ${current + 1} de ${count}`}
          className="absolute inset-0 cursor-zoom-in outline-offset-[-2px]"
        >
          <img
            src={image.url}
            alt={image.altText || `${name}, foto ${current + 1}`}
            className="h-full w-full object-contain p-2"
          />
        </button>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-surface-container/90 text-on-surface"
        >
          <Icon name="zoom_in" className="text-[18px]" />
        </span>
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Foto anterior"
              className={`${arrow} left-2`}
            >
              <Icon name="chevron_left" className="text-[26px]" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Foto siguiente"
              className={`${arrow} right-2`}
            >
              <Icon name="chevron_right" className="text-[26px]" />
            </button>
            <span
              aria-hidden="true"
              className="tnum pointer-events-none absolute bottom-2 right-2 rounded-full bg-surface-container/90 px-2 py-0.5 text-[11px] font-medium text-on-surface"
            >
              {current + 1} / {count}
            </span>
          </>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        Foto {current + 1} de {count}
      </p>

      {count > 1 && (
        <PhotoThumbs images={images} current={current} onSelect={setIndex} name={name} />
      )}

      {showStore && offer && (
        <p className="text-body-sm text-outline">Fotos de {offer.store.name}</p>
      )}

      <PhotoViewer
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        images={images}
        index={current}
        onIndex={setIndex}
        name={name}
      />
    </div>
  );
}
