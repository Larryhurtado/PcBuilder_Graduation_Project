import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { formatCOP } from '../shared/lib/format.js';
import { categoryLabels } from '../shared/lib/specs.js';
import CategoryIcon from '../shared/ui/CategoryIcon.jsx';
import Icon from '../shared/ui/Icon.jsx';
import { useSearchSuggestions } from './suggestions.js';

const isTyping = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const optionClass = (active) =>
  `flex min-h-11 w-full cursor-pointer items-center gap-space-sm rounded-lg px-space-sm py-1.5 text-left transition-colors motion-reduce:transition-none ${
    active
      ? 'bg-surface-variant text-on-surface'
      : 'text-on-surface-variant hover:bg-surface-variant'
  }`;

/**
 * Buscador global de la barra superior (HU-03). Al enviar lleva al catálogo con `?q=`; mientras se
 * escribe sugiere piezas, y al elegir una lleva a su ficha. Es un "combobox" accesible: flechas
 * para recorrer, Enter para elegir, Escape para cerrar. Con `shortcut`, la tecla "/" enfoca el
 * campo desde cualquier parte de la página.
 * @param {{ className?: string, inputClassName?: string, shortcut?: boolean, onSubmitted?: () => void }} props
 */
export default function SearchForm({
  className = '',
  inputClassName = '',
  shortcut = false,
  onSubmitted,
}) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const id = useId();
  const listId = `${id}-sugerencias`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useSearchSuggestions(query);

  useEffect(() => {
    if (!shortcut) return undefined;
    const onKeyDown = (event) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target)
      )
        return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shortcut]);

  const text = query.trim();
  const { items } = suggestions;
  // La última opción lleva a todos los resultados del catálogo
  const total = items.length + (items.length > 0 ? 1 : 0);
  const visible =
    open && text.length >= 2 && (suggestions.loading || suggestions.failed || suggestions.ready);
  const optionId = (index) => `${id}-opcion-${index}`;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const goToCatalog = () => {
    if (!text) return;
    close();
    navigate({ pathname: '/catalogo', search: `?${new URLSearchParams({ q: text })}` });
    onSubmitted?.();
  };
  const goToProduct = (item) => {
    close();
    setQuery('');
    navigate(`/producto/${item.id}`);
    onSubmitted?.();
  };
  const choose = (index) => (index < items.length ? goToProduct(items[index]) : goToCatalog());

  const submit = (event) => {
    event.preventDefault();
    if (visible && active >= 0 && active < total) choose(active);
    else goToCatalog();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      if (visible) {
        // Cierra solo las sugerencias, no el menú móvil ni nada que esté detrás
        event.stopPropagation();
        // El navegador vacía los campos de búsqueda con Escape: aquí solo debe cerrar la lista
        event.preventDefault();
        close();
      }
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (total === 0) return;
      event.preventDefault();
      setOpen(true);
      // Abajo recorre hacia el final y vuelve al principio; arriba, al revés (desde el campo va a la última)
      setActive((current) =>
        event.key === 'ArrowDown' ? (current + 1) % total : current <= 0 ? total - 1 : current - 1,
      );
    }
  };

  // Al salir del buscador (clic fuera o Tab) se cierran las sugerencias
  const onBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  };

  let status = '';
  if (visible) {
    if (suggestions.loading) status = 'Buscando sugerencias…';
    else if (suggestions.failed) status = 'No se pudieron cargar las sugerencias';
    else if (items.length === 0) status = 'Sin sugerencias para lo que escribiste';
    else status = `${items.length} sugerencias. Usa las flechas arriba y abajo para recorrerlas.`;
  }

  return (
    <form
      role="search"
      aria-label="Buscar en PcBuilder"
      onSubmit={submit}
      onBlur={onBlur}
      className={`relative flex items-center ${className}`}
    >
      <Icon
        name="search"
        className="pointer-events-none absolute left-3 text-[18px] text-outline"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={visible && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? optionId(active) : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Buscar CPU, GPU, tienda..."
        aria-label="Buscar componentes o tiendas"
        autoComplete="off"
        className={`h-10 w-full rounded-xl border border-outline-variant bg-surface pl-9 pr-8 text-body-sm text-on-surface transition-colors focus:border-primary-container focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-primary-container/25 ${inputClassName}`}
      />
      {shortcut && (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 rounded border border-outline-variant bg-surface-variant px-1.5 py-0.5 text-[10px] text-outline"
        >
          /
        </kbd>
      )}

      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {status}
      </p>

      {visible && (
        <div
          // Evita que pulsar una sugerencia le quite el foco al campo antes de elegirla
          onMouseDown={(event) => event.preventDefault()}
          className="absolute right-0 top-full z-50 mt-2 w-[max(100%,22rem)] max-w-[calc(100vw-2rem)] rounded-2xl border border-outline-variant bg-surface-container-high p-space-xs shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {items.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Sugerencias de búsqueda">
              {items.map((item, index) => (
                <li
                  key={item.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  onClick={() => goToProduct(item)}
                  onMouseMove={() => setActive(index)}
                  className={optionClass(index === active)}
                >
                  <CategoryIcon
                    category={item.category}
                    className="h-6 w-6 shrink-0 text-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label-md text-on-surface">
                      {item.displayName}
                    </span>
                    <span className="block truncate text-body-sm text-on-surface-variant">
                      {categoryLabels[item.category]} ·{' '}
                      {item.minPriceCop === null
                        ? 'sin ofertas por ahora'
                        : `desde ${formatCOP(item.minPriceCop)}`}
                    </span>
                  </span>
                </li>
              ))}
              <li
                id={optionId(items.length)}
                role="option"
                aria-selected={active === items.length}
                onClick={goToCatalog}
                onMouseMove={() => setActive(items.length)}
                className={`${optionClass(active === items.length)} mt-1 border-t border-outline-variant text-label-md text-primary`}
              >
                Ver todos los resultados de «{text}»
              </li>
            </ul>
          ) : (
            <p id={listId} className="px-space-sm py-space-sm text-body-sm text-on-surface-variant">
              {suggestions.loading
                ? 'Buscando…'
                : suggestions.failed
                  ? 'No pudimos cargar las sugerencias. Pulsa Enter para buscar en el catálogo.'
                  : `Sin coincidencias. Pulsa Enter para buscar «${text}» en el catálogo.`}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
