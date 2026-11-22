/**
 * Fila de miniaturas de una galería: una por foto, la actual resaltada. Se usa bajo la foto grande
 * y en el visor ampliado.
 * @param {{ images: { url: string, altText: string | null }[], current: number, onSelect: (index: number) => void, name: string, size?: string }} props
 */
export default function PhotoThumbs({ images, current, onSelect, name, size = 'h-14 w-14' }) {
  return (
    <ul aria-label={`Fotos de ${name}`} className="flex flex-wrap gap-space-xs">
      {images.map((image, index) => (
        <li key={`${image.url}-${index}`} className="list-none">
          <button
            type="button"
            onClick={() => onSelect(index)}
            aria-label={`Ver foto ${index + 1} de ${images.length}`}
            aria-current={index === current ? 'true' : undefined}
            className={`flex items-center justify-center overflow-hidden rounded-lg bg-white p-1 outline-offset-2 transition-shadow motion-reduce:transition-none ${size} ${
              index === current
                ? 'ring-2 ring-primary'
                : 'opacity-75 ring-1 ring-outline-variant hover:opacity-100'
            }`}
          >
            <img src={image.url} alt="" loading="lazy" className="h-full w-full object-contain" />
          </button>
        </li>
      ))}
    </ul>
  );
}
