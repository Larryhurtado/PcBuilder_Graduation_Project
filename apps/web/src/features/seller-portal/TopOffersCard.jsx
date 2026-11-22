import { Link } from 'react-router';
import { formatCOP } from '../../shared/lib/format.js';
import { categoryLabels } from '../../shared/lib/specs.js';
import { useSession } from '../../shared/session/useSession.js';
import ErrorNotice from '../../shared/ui/ErrorNotice.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import { number, card } from './kpi.jsx';
import { useTopOffers } from './queries.js';

const STATUS_NOTE = {
  paused: 'Pausada',
  draft: 'Borrador',
  deleted: 'Dada de baja',
};

/**
 * Las ofertas con más clics a WhatsApp (y luego más visitas) en el rango elegido. Una oferta que se
 * dio de baja después de recibir eventos sigue contando, pero ya sin nombre ni precio.
 * @param {{ range: { from: string, to: string }, withLink?: boolean }} props
 */
export default function TopOffersCard({ range, withLink = false }) {
  const { user } = useSession();
  const top = useTopOffers(user?.id, range);
  const items = top.data ?? [];

  return (
    <section aria-labelledby="top-titulo" className={`${card} space-y-space-md`}>
      <div>
        <h2 id="top-titulo" className="text-headline-sm text-on-surface">
          Productos con más clics
        </h2>
        <p className="text-body-sm text-on-surface-variant">
          Las piezas de tu catálogo con más intención de compra del {range.from} al {range.to}.
        </p>
      </div>

      {top.isError ? (
        <ErrorNotice
          message="No pudimos cargar los productos con más clics."
          onRetry={top.refetch}
        />
      ) : top.isPending ? (
        <div
          role="status"
          aria-label="Cargando los productos con más clics"
          className="h-40 rounded-xl bg-surface motion-safe:animate-pulse"
        />
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-surface p-space-md text-body-sm text-on-surface-variant">
          Todavía no hay visitas ni clics por producto en estas fechas. Aparecerán aquí cuando los
          compradores abran tus ofertas.
        </p>
      ) : (
        <ol className="space-y-space-xs">
          {items.map((item, index) => (
            <li
              key={item.offerId}
              className="flex items-center gap-space-sm rounded-xl bg-surface p-space-sm"
            >
              <span
                aria-hidden="true"
                className="tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-label-md text-primary"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="truncate text-label-md text-on-surface">
                  {item.displayName ?? 'Oferta dada de baja'}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-on-surface-variant">
                  {item.category && <span>{categoryLabels[item.category] ?? item.category}</span>}
                  {item.priceCop !== null && (
                    <span className="tnum">{formatCOP(item.priceCop)}</span>
                  )}
                  {STATUS_NOTE[item.status] && (
                    <span className="rounded bg-surface-container px-1.5 py-0.5 text-[11px] font-medium">
                      {STATUS_NOTE[item.status]}
                    </span>
                  )}
                </p>
              </div>
              <dl className="tnum flex shrink-0 gap-space-md text-right">
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-outline">
                    Clics
                  </dt>
                  <dd className="text-label-md text-on-surface">
                    {number.format(item.whatsappClicks)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-outline">
                    Visitas
                  </dt>
                  <dd className="text-label-md text-on-surface-variant">
                    {number.format(item.views)}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
      )}

      {withLink && (
        <Link
          to="/vendedor/inventario"
          className="inline-flex min-h-11 items-center gap-1 text-label-md font-semibold text-primary hover:underline"
        >
          Ver catálogo completo
          <Icon name="arrow_forward" className="text-[16px]" />
        </Link>
      )}
    </section>
  );
}
