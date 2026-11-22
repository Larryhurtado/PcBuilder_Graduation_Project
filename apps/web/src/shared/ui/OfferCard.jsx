import { Link } from 'react-router';
import { formatCOP, formatWarranty } from '../lib/format.js';
import { specLine, specPills } from '../lib/specs.js';
import ConditionChip from './ConditionChip.jsx';
import Icon from './Icon.jsx';
import OfferImage from './OfferImage.jsx';
import WhatsAppLink from './WhatsAppLink.jsx';

const place = ({ city, commercialCenter }) => [city, commercialCenter].filter(Boolean).join(' • ');

/**
 * Tarjeta de oferta (inicio, catálogo, perfil de tienda y alternativas). Toda la tarjeta lleva a la
 * ficha del componente; los botones quedan por encima del enlace.
 *
 * Es horizontal (foto a la izquierda, datos a la derecha) cuando la propia tarjeta tiene sitio
 * (consulta de contenedor, no de pantalla) y vertical cuando es angosta, como en móvil. Las zonas
 * van siempre en el mismo orden y el precio con los botones abajo, así que el título largo o corto
 * no mueve nada: el título se corta en 2 líneas y trae el nombre completo al pasar el mouse.
 *
 * `favorite` y `actions` son ranuras opcionales (corazón de favoritos y botones de armado, que
 * viven en otras funciones); sin `actions` la tarjeta ofrece solo "Contactar por WhatsApp".
 * @param {{ offer: import('zod').infer<typeof import('@hw/contracts').offerListItemSchema>, favorite?: import('react').ReactNode, actions?: import('react').ReactNode }} props
 */
export default function OfferCard({ offer, favorite = null, actions = null }) {
  const { component, store } = offer;
  const line = specLine(component.category, component.specs);
  const pills = specPills(component.category, component.specs);

  return (
    <div className="@container h-full">
      <article className="relative flex h-full flex-col gap-space-md rounded-2xl bg-surface-container p-space-md @min-[26rem]:flex-row">
        <OfferImage
          offer={offer}
          className="aspect-4/3 w-full @min-[26rem]:aspect-auto @min-[26rem]:w-36 @min-[26rem]:shrink-0 @min-[26rem]:self-stretch"
          iconClassName="h-14 w-14"
        >
          <ConditionChip condition={offer.condition} className="absolute left-2 top-2" />
        </OfferImage>

        <div className="flex min-w-0 flex-1 flex-col gap-space-xs">
          <div className="flex items-start justify-between gap-space-xs">
            <h3 className="line-clamp-2 text-[1.0625rem] font-semibold leading-snug text-on-surface">
              <Link
                to={`/producto/${component.id}`}
                title={component.displayName}
                className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
              >
                {component.displayName}
              </Link>
            </h3>
            {favorite}
          </div>

          {line && (
            <p className="tnum truncate text-body-sm text-on-surface-variant" title={line}>
              {line}
            </p>
          )}

          {pills.length > 0 && (
            <ul className="flex flex-wrap gap-space-xs" aria-label="Datos técnicos">
              {pills.map((pill) => (
                <li
                  key={pill}
                  className="tnum list-none rounded bg-surface px-2 py-0.5 text-[11px] font-medium text-on-surface-variant"
                >
                  {pill}
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-0.5 text-body-sm">
            <p className="flex items-center gap-1.5 text-on-surface">
              <Icon name="storefront" className="text-[16px] text-tertiary" />
              <span className="truncate font-medium">{store.name}</span>
            </p>
            <p className="flex items-center gap-1.5 text-outline">
              <Icon name="location_on" className="text-[16px]" />
              <span className="truncate">{place(store)}</span>
            </p>
          </div>

          <div className="mt-auto space-y-space-sm pt-space-xs">
            <div>
              <span className="tnum block text-headline-md font-bold text-on-surface">
                <span className="sr-only">Precio </span>
                {formatCOP(offer.priceCop)}
              </span>
              <span className="block text-[11px] text-outline">
                {formatWarranty(offer.warrantyMonths)}
              </span>
            </div>
            <div className="relative z-10 flex gap-space-xs">
              {actions}
              <WhatsAppLink
                offer={offer}
                variant={actions ? 'inline' : 'button'}
                className="flex-1"
              />
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}

/** Marcador de carga con las mismas proporciones que la tarjeta (horizontal si hay sitio). */
export function OfferCardSkeleton() {
  return (
    <div className="@container h-full" aria-hidden="true">
      <div className="flex h-full animate-pulse flex-col gap-space-md rounded-2xl bg-surface-container p-space-md motion-reduce:animate-none @min-[26rem]:flex-row">
        <div className="aspect-4/3 w-full rounded-xl bg-surface-container-low @min-[26rem]:aspect-auto @min-[26rem]:w-36 @min-[26rem]:shrink-0 @min-[26rem]:self-stretch" />
        <div className="flex min-w-0 flex-1 flex-col gap-space-xs">
          <div className="h-6 w-3/4 rounded bg-surface-variant" />
          <div className="h-4 w-full rounded bg-surface-variant" />
          <div className="h-4 w-2/3 rounded bg-surface-variant" />
          <div className="h-4 w-1/2 rounded bg-surface-variant" />
          <div className="mt-auto h-7 w-1/2 rounded bg-surface-variant" />
          <div className="h-11 rounded-xl bg-surface-variant" />
        </div>
      </div>
    </div>
  );
}
