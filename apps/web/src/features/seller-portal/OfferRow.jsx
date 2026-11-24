import { Link } from 'react-router';
import { formatWarranty } from '../../shared/lib/format.js';
import { categoryLabels } from '../../shared/lib/specs.js';
import ConditionChip from '../../shared/ui/ConditionChip.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import OfferThumb from '../../shared/ui/OfferThumb.jsx';
import PriceCell from './PriceCell.jsx';
import StockCell from './StockCell.jsx';

/** Columnas de la tabla en pantallas grandes; en el celular cada oferta es una tarjeta. */
// La tabla de columnas solo desde 1280 px (con el menú lateral del portal en 1024 px no cabe): por
// debajo cada oferta es una tarjeta. La garantía va debajo de la condición para darle ancho al nombre.
export const COLUMNS = 'xl:grid-cols-[minmax(0,1fr)_8.5rem_12.5rem_9rem_6rem]';

function Label({ children }) {
  return (
    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-outline xl:hidden">
      {children}
    </span>
  );
}

/**
 * Una oferta del inventario: componente, condición, precio con edición rápida, garantía, interruptor
 * de visibilidad y acciones. `canEdit` es falso mientras el negocio no esté verificado: la API no
 * deja editar ni pausar, pero sí eliminar.
 * @param {{ offer: any, canEdit: boolean, togglePending: boolean, onToggle: () => void, onSavePrice: (price: number) => Promise<unknown>, onSaveStock: (stock: number | null) => Promise<unknown>, onDelete: () => void }} props
 */
export default function OfferRow({
  offer,
  canEdit,
  togglePending,
  onToggle,
  onSavePrice,
  onSaveStock,
  onDelete,
}) {
  const { component } = offer;
  const name = component.displayName;
  const active = offer.status === 'active';
  const draft = offer.status === 'draft';
  const outOfStock = active && offer.outOfStock === true;

  return (
    <li
      className={`grid gap-space-sm md:grid-cols-2 rounded-2xl bg-surface-container p-space-md xl:items-center xl:gap-space-md xl:rounded-none xl:bg-transparent xl:px-space-lg xl:py-space-sm ${COLUMNS}`}
    >
      <div className="flex min-w-0 items-center gap-space-sm md:col-span-2 xl:col-span-1">
        <OfferThumb
          offer={offer}
          className={active ? 'h-12 w-12 text-primary' : 'h-12 w-12 text-outline'}
        />
        <div className="min-w-0 space-y-1">
          <p className="text-label-md leading-snug text-on-surface">{name}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm text-on-surface-variant">
            <span className="rounded bg-surface px-2 py-0.5 text-[11px] font-medium">
              {component.brand}
            </span>
            {categoryLabels[component.category] ?? component.category}
          </p>
          {offer.sku && <p className="tnum text-body-sm text-outline">SKU {offer.sku}</p>}
          <StockCell offer={offer} canEdit={canEdit} onSave={onSaveStock} />
        </div>
      </div>

      <div>
        <Label>Condición</Label>
        <ConditionChip condition={offer.condition} />
        <span className="tnum mt-1 hidden text-body-sm text-on-surface-variant xl:block">
          {formatWarranty(offer.warrantyMonths)}
        </span>
      </div>

      <div>
        <Label>Precio (COP)</Label>
        <PriceCell offer={offer} canEdit={canEdit} onSave={onSavePrice} />
      </div>

      <div className="xl:hidden">
        <Label>Garantía</Label>
        <span className="tnum text-body-sm text-on-surface-variant">
          {formatWarranty(offer.warrantyMonths)}
        </span>
      </div>

      <div>
        <Label>Estado y visibilidad</Label>
        <button
          type="button"
          role="switch"
          aria-checked={active}
          aria-label={`Visibilidad de ${name}`}
          onClick={onToggle}
          disabled={!canEdit || togglePending}
          title={canEdit ? undefined : 'Disponible cuando tu negocio esté verificado'}
          className="flex min-h-11 items-center gap-2 rounded-lg pr-2 text-label-md disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none ${
              active ? 'bg-compatible' : 'bg-surface-variant'
            }`}
          >
            <span
              className={`h-5 w-5 rounded-full bg-surface transition-transform motion-reduce:transition-none ${
                active ? 'translate-x-5' : ''
              }`}
            />
          </span>
          <span
            className={`flex items-center gap-1 ${
              outOfStock
                ? 'text-unverifiable'
                : active
                  ? 'text-compatible'
                  : 'text-on-surface-variant'
            }`}
          >
            <Icon
              name={
                outOfStock
                  ? 'inventory_2'
                  : active
                    ? 'check_circle'
                    : draft
                      ? 'edit_note'
                      : 'pause_circle'
              }
              className="text-[16px]"
            />
            {outOfStock ? 'Sin existencias' : active ? 'Visible' : draft ? 'Borrador' : 'Pausado'}
          </span>
        </button>
      </div>

      <div className="flex items-center gap-1 md:col-span-2 xl:col-span-1 xl:justify-end">
        {canEdit ? (
          <Link
            to={`/vendedor/publicar?editar=${offer.offerId}`}
            aria-label={`Editar ${name}`}
            title="Editar la oferta"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-outline transition-colors hover:bg-surface hover:text-on-surface"
          >
            <Icon name="edit_note" className="text-[22px]" />
          </Link>
        ) : (
          <button
            type="button"
            disabled
            aria-label={`Editar ${name}`}
            title="Disponible cuando tu negocio esté verificado"
            className="flex h-11 w-11 cursor-not-allowed items-center justify-center rounded-lg text-outline opacity-50"
          >
            <Icon name="edit_note" className="text-[22px]" />
          </button>
        )}
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Eliminar ${name}`}
          title="Eliminar la oferta"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-outline transition-colors hover:bg-incompatible/10 hover:text-incompatible"
        >
          <Icon name="delete" className="text-[22px]" />
        </button>
      </div>
    </li>
  );
}
