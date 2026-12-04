import { componentCategories } from '@hw/contracts';
import { useId, useMemo, useState } from 'react';
import { formatCOPAmount } from '../../shared/lib/format.js';
import { categoryLabels } from '../../shared/lib/specs.js';
import CategoryIcon from '../../shared/ui/CategoryIcon.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import { useStores } from '../stores/queries.js';
import { CONDITIONS, FACETS, countFilters } from './filters.js';

const radioRow =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-body-sm text-on-surface-variant transition-colors hover:bg-surface-container-high has-checked:bg-primary-container has-checked:text-on-primary-container has-focus-visible:outline-2 has-focus-visible:outline-primary';

const input =
  'h-11 w-full rounded-xl border border-outline-variant bg-surface px-3 text-body-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-3 focus:ring-primary-container/25';

function Section({ title, aside, children }) {
  return (
    <fieldset className="space-y-space-sm border-0 p-0">
      <legend className="mb-space-sm flex w-full items-center justify-between text-label-sm uppercase tracking-wider text-outline">
        <span>{title}</span>
        {aside && <span className="normal-case tracking-normal text-secondary">{aside}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

/** Cuántas facetas se muestran abiertas de entrada; las demás se despliegan al tocarlas. */
const OPEN_FACETS = 3;

/**
 * Un atributo técnico: su título (con cuántas opciones hay elegidas) y sus opciones como botones.
 * Se pliega para que las categorías con muchos atributos no hagan el panel interminable; si tiene
 * algo elegido, siempre se ve abierto.
 */
function FacetGroup({ facet, index, selected, isOn, onToggle }) {
  const [open, setOpen] = useState(index < OPEN_FACETS || selected > 0);
  // Si algo se elige (o llega elegido en la URL) el grupo se abre solo
  const [wasSelected, setWasSelected] = useState(selected > 0);
  if (selected > 0 !== wasSelected) {
    setWasSelected(selected > 0);
    if (selected > 0) setOpen(true);
  }

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group border-t border-outline-variant/40 pt-1"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-label-md text-on-surface-variant marker:hidden [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {facet.label}
          {selected > 0 && (
            <span className="tnum rounded-full bg-primary-container px-1.5 text-[11px] text-on-primary-container">
              {selected}
            </span>
          )}
        </span>
        <Icon
          name="expand_more"
          className="text-[20px] text-outline transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div
        role="group"
        aria-label={facet.label}
        className="flex flex-wrap gap-space-xs pb-space-sm"
      >
        {facet.options.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={isOn(facet, value)}
            onClick={() => onToggle(facet, value)}
            className="tnum min-h-9 rounded-lg border border-outline-variant bg-surface px-3 text-code-metric text-on-surface-variant transition-colors hover:bg-surface-variant aria-pressed:border-transparent aria-pressed:bg-primary-container aria-pressed:text-on-primary-container"
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}

const digits = (value) => value.replace(/\D/g, '').slice(0, 12);
const display = (value) => (value ? formatCOPAmount(Number(value)) : '');

/** Precio mínimo y máximo en COP; se aplican al salir del campo o con Enter. */
function PriceRange({ minPrice, maxPrice, onCommit }) {
  const [min, setMin] = useState(minPrice ?? '');
  const [max, setMax] = useState(maxPrice ?? '');
  const [error, setError] = useState('');
  // Si el filtro cambia desde fuera (o al aplicarse), solo se actualiza el campo que cambió: así
  // no se pierde lo que se está escribiendo en el otro ni el foco (H-005)
  const [applied, setApplied] = useState({ minPrice, maxPrice });
  if (applied.minPrice !== minPrice || applied.maxPrice !== maxPrice) {
    setApplied({ minPrice, maxPrice });
    if (applied.minPrice !== minPrice) setMin(minPrice ?? '');
    if (applied.maxPrice !== maxPrice) setMax(maxPrice ?? '');
    setError('');
  }

  const commit = () => {
    if (min && max && Number(min) > Number(max)) {
      setError('El mínimo no puede ser mayor que el máximo.');
      return;
    }
    setError('');
    onCommit({ minPrice: min || undefined, maxPrice: max || undefined });
  };

  const field = (label, value, setValue) => (
    <label className="space-y-1 text-label-sm text-outline">
      <span>{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-body-sm text-outline">
          $
        </span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Precio ${label.toLowerCase()} en pesos colombianos`}
          value={display(value)}
          onChange={(event) => setValue(digits(event.target.value))}
          onBlur={commit}
          className={`${input} tnum pl-7`}
        />
      </span>
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
      className="space-y-space-xs"
    >
      <div className="grid grid-cols-2 gap-space-sm">
        {field('Mínimo', min, setMin)}
        {field('Máximo', max, setMax)}
      </div>
      {error && (
        <p role="alert" className="text-code-metric text-error">
          {error}
        </p>
      )}
      <button type="submit" className="sr-only">
        Aplicar precio
      </button>
    </form>
  );
}

/** Ciudades con tienda verificada, armadas con GET /stores (con sus centros y cantidad de ofertas). */
function useCities() {
  const stores = useStores({ limit: 50 });
  const cities = useMemo(() => {
    const byCity = new Map();
    for (const store of stores.data?.items ?? []) {
      if (!store.city) continue;
      const entry = byCity.get(store.city) ?? { city: store.city, centers: new Set(), offers: 0 };
      if (store.commercialCenter) entry.centers.add(store.commercialCenter);
      entry.offers += store.offersCount;
      byCity.set(store.city, entry);
    }
    return [...byCity.values()].map((entry) => ({ ...entry, centers: [...entry.centers] }));
  }, [stores.data]);
  return {
    cities,
    isPending: stores.isPending,
    isError: stores.isError,
    refetch: stores.refetch,
  };
}

/**
 * Panel de filtros: categoría, precio, condición, ubicación y atributos técnicos de la categoría.
 * Cada cambio se aplica al instante (se guarda en la URL).
 * @param {{ filters: ReturnType<typeof import('./filters.js').parseFilters>, update: (patch: object) => void, clear: () => void, titleId?: string }} props
 */
export default function FilterPanel({ filters, update, clear, titleId }) {
  const name = useId();
  const {
    cities,
    isPending: citiesPending,
    isError: citiesError,
    refetch: refetchCities,
  } = useCities();
  const facets = FACETS[filters.category] ?? [];
  const active = countFilters(filters);

  const conditionChecked = {
    new: !filters.condition || filters.condition === 'new',
    used: !filters.condition || filters.condition === 'used',
  };
  const toggleCondition = (value) => {
    const next = { ...conditionChecked, [value]: !conditionChecked[value] };
    if (!next.new && !next.used) return; // siempre queda una condición marcada
    update({ condition: next.new && next.used ? undefined : next.new ? 'new' : 'used' });
  };

  const toggleFacet = (facet, value) => {
    const current = filters[facet.key];
    if (facet.multiple) {
      const list = current ?? [];
      update({
        [facet.key]: list.includes(value)
          ? list.filter((item) => item !== value)
          : [...list, value],
      });
    } else {
      update({ [facet.key]: current === value ? undefined : value });
    }
  };
  const isOn = (facet, value) =>
    facet.multiple ? (filters[facet.key] ?? []).includes(value) : filters[facet.key] === value;

  return (
    <div className="space-y-space-lg">
      <div className="flex items-center justify-between gap-space-sm">
        <h2 id={titleId} className="flex items-center gap-2 text-headline-sm text-on-surface">
          <Icon name="filter_alt" className="text-[20px] text-primary" />
          Filtros de búsqueda
        </h2>
        <button
          type="button"
          onClick={clear}
          disabled={active === 0}
          className="min-h-11 px-1 text-label-sm text-secondary transition-colors hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
        >
          Restablecer
        </button>
      </div>

      <Section title="Categoría">
        <div role="radiogroup" aria-label="Categoría" className="space-y-0.5">
          {[
            [undefined, 'Todas las categorías'],
            ...componentCategories.map((id) => [id, categoryLabels[id]]),
          ].map(([id, label]) => (
            <label key={id ?? 'all'} className={radioRow}>
              <input
                type="radio"
                name={`${name}-categoria`}
                checked={filters.category === id}
                onChange={() => update({ category: id })}
                className="sr-only"
              />
              {id ? (
                <CategoryIcon category={id} className="h-[18px] w-[18px] shrink-0" />
              ) : (
                <Icon name="apps" className="text-[18px]" />
              )}
              <span>{label}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Rango de precio" aside="COP ($)">
        <PriceRange minPrice={filters.minPrice} maxPrice={filters.maxPrice} onCommit={update} />
      </Section>

      <Section title="Condición">
        <div className="space-y-0.5">
          {CONDITIONS.map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-body-sm text-on-surface hover:bg-surface-container-high"
            >
              <input
                type="checkbox"
                checked={conditionChecked[value]}
                onChange={() => toggleCondition(value)}
                className="h-5 w-5 shrink-0 rounded-md border border-outline-variant bg-surface accent-primary-container"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Ubicación">
        {citiesPending && (
          <p className="px-2 text-body-sm text-outline" role="status">
            Cargando ubicaciones…
          </p>
        )}
        {citiesError && (
          <div className="space-y-1 px-2">
            <p role="alert" className="text-body-sm text-outline">
              No pudimos cargar las ubicaciones.
            </p>
            <button
              type="button"
              onClick={() => refetchCities()}
              className="min-h-11 text-label-md text-primary hover:underline"
            >
              Reintentar
            </button>
          </div>
        )}
        {!citiesPending && !citiesError && (
          <div role="radiogroup" aria-label="Ciudad" className="space-y-0.5">
            {[{ city: undefined }, ...cities].map((entry) => (
              <label key={entry.city ?? 'all'} className={radioRow}>
                <input
                  type="radio"
                  name={`${name}-ciudad`}
                  checked={filters.city === entry.city}
                  onChange={() => update({ city: entry.city })}
                  className="sr-only"
                />
                <span className="flex-1">
                  {entry.city ?? 'Todas las ciudades'}
                  {entry.centers?.length > 0 && (
                    <span className="block text-code-metric opacity-80">
                      {entry.centers.join(', ')}
                    </span>
                  )}
                </span>
                {entry.offers !== undefined && (
                  <span className="tnum text-code-metric opacity-80">{entry.offers}</span>
                )}
              </label>
            ))}
          </div>
        )}
      </Section>

      <Section
        title="Atributos técnicos"
        aside={filters.category ? categoryLabels[filters.category] : undefined}
      >
        {!filters.category && (
          <p className="text-body-sm text-outline">
            Elige una categoría para filtrar por sus atributos técnicos.
          </p>
        )}
        {filters.category && facets.length === 0 && (
          <p className="text-body-sm text-outline">
            Esta categoría todavía no tiene atributos técnicos para filtrar.
          </p>
        )}
        {facets.map((facet, index) => (
          <FacetGroup
            key={facet.key}
            facet={facet}
            index={index}
            selected={
              facet.multiple ? (filters[facet.key] ?? []).length : filters[facet.key] ? 1 : 0
            }
            isOn={isOn}
            onToggle={toggleFacet}
          />
        ))}
      </Section>

      <aside className="space-y-space-xs rounded-2xl bg-surface-container p-space-md">
        <p className="flex items-center gap-2 text-label-md font-semibold text-secondary">
          <Icon name="verified_user" className="text-[18px]" />
          Comercios verificados
        </p>
        <p className="text-body-sm text-on-surface-variant">
          Solo se publican ofertas de comercios cuya existencia como negocio fue verificada con
          documentos. La verificación no garantiza el cumplimiento de sus ofertas.
        </p>
      </aside>
    </div>
  );
}
