import { getErrorMessage } from '../../shared/api/client.js';
import ErrorNotice from '../../shared/ui/ErrorNotice.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import OfferCard, { OfferCardSkeleton } from '../../shared/ui/OfferCard.jsx';
import { alternativeCriterion, ALTERNATIVES_LIMIT } from './alternatives.js';
import { useAlternatives } from './queries.js';

const grid = 'grid grid-cols-1 gap-space-lg sm:grid-cols-2 lg:grid-cols-4';

/**
 * Alternativas directas: otras piezas de la categoría que comparten el dato clave de la que se está
 * viendo, con su mejor oferta. Cada tarjeta lleva a la ficha de esa pieza.
 * @param {{ component: { id: string, category: string, specs: Record<string, any> } }} props
 */
export default function Alternatives({ component }) {
  const { data, isPending, isError, error, refetch } = useAlternatives(component);

  return (
    <section aria-labelledby="alternatives-title" className="space-y-space-md">
      <div className="flex items-start gap-space-sm">
        <Icon name="compare_arrows" className="mt-0.5 text-[24px] text-outline" />
        <div>
          <h2 id="alternatives-title" className="text-headline-md text-on-surface">
            Alternativas directas
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            {alternativeCriterion(component)}, de menor a mayor precio.
          </p>
        </div>
      </div>

      {isPending && (
        <div className={grid} role="status" aria-label="Cargando alternativas">
          {Array.from({ length: ALTERNATIVES_LIMIT }, (_, index) => (
            <OfferCardSkeleton key={index} />
          ))}
        </div>
      )}

      {isError && <ErrorNotice message={getErrorMessage(error)} onRetry={() => refetch()} />}

      {data?.length === 0 && (
        <p className="rounded-2xl bg-surface-container p-space-md text-body-md text-on-surface-variant">
          Todavía no hay otras piezas equivalentes con ofertas publicadas.
        </p>
      )}

      {data?.length > 0 && (
        <ul className={grid}>
          {data.map((offer) => (
            <li key={offer.offerId} className="flex list-none">
              <div className="flex w-full flex-col [&>article]:flex-1">
                <OfferCard offer={offer} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
