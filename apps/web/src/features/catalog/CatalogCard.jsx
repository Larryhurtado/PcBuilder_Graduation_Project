import OfferCard, { OfferCardSkeleton } from '../../shared/ui/OfferCard.jsx';
import FavoriteButton from '../favorites/FavoriteButton.jsx';
import { AddToBuildButton } from './OfferActions.jsx';

/**
 * Tarjeta de oferta del catálogo y del perfil de tienda: la tarjeta común con el corazón de
 * favoritos y el botón "Al ensamble".
 * @param {{ offer: import('zod').infer<typeof import('@hw/contracts').offerListItemSchema>, inBuild: boolean, replaces: boolean, onAdd: (offer: any) => void }} props
 */
export default function CatalogCard({ offer, inBuild, replaces, onAdd }) {
  return (
    <OfferCard
      offer={offer}
      favorite={
        <FavoriteButton
          component={offer.component}
          className="relative z-10 -mr-2 -mt-2 shrink-0"
        />
      }
      actions={
        <AddToBuildButton
          offer={offer}
          inBuild={inBuild}
          replaces={replaces}
          onAdd={onAdd}
          className="flex-1"
        />
      }
    />
  );
}

/** Marcador de carga de la tarjeta del catálogo. */
export const CatalogCardSkeleton = OfferCardSkeleton;
