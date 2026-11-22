import Dialog from '../../shared/ui/Dialog.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import PhotoThumbs from './PhotoThumbs.jsx';

const TITLE_ID = 'visor-fotos-titulo';

const arrow =
  'absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface-container/90 text-on-surface transition-colors hover:bg-surface-container-high motion-reduce:transition-none';

/**
 * Visor para ver las fotos de una oferta en grande. Flechas y teclado (← →) para pasar de foto,
 * Escape o la X para cerrar.
 * @param {{ open: boolean, onClose: () => void, images: { url: string, altText: string | null }[], index: number, onIndex: (index: number) => void, name: string }} props
 */
export default function PhotoViewer({ open, onClose, images, index, onIndex, name }) {
  const count = images.length;
  const go = (delta) => onIndex((index + delta + count) % count);
  const image = images[index];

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

  return (
    <Dialog open={open && count > 0} onClose={onClose} labelledBy={TITLE_ID} className="max-w-5xl!">
      {image && (
        // El manejador de teclado recibe las flechas de los botones del visor (el foco siempre está dentro)
        <div className="space-y-space-md p-space-md" onKeyDown={handleKeyDown}>
          <div className="flex items-center justify-between gap-space-sm">
            <h2 id={TITLE_ID} className="min-w-0 text-label-md text-on-surface">
              <span className="block truncate">{name}</span>
              <span className="tnum text-body-sm font-normal text-outline" aria-live="polite">
                Foto {index + 1} de {count}
              </span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar fotos"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-outline transition-colors hover:bg-surface-variant hover:text-on-surface"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>

          <div className="relative flex h-[min(65vh,44rem)] items-center justify-center rounded-xl bg-white p-3">
            <img
              src={image.url}
              alt={image.altText || `${name}, foto ${index + 1}`}
              className="max-h-full max-w-full object-contain"
            />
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
              </>
            )}
          </div>

          {count > 1 && (
            <PhotoThumbs images={images} current={index} onSelect={onIndex} name={name} />
          )}
        </div>
      )}
    </Dialog>
  );
}
