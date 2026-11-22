import { useOfferDetail } from './queries.js';

/**
 * Notas comerciales que el vendedor escribió al publicar la oferta elegida (estado de la caja,
 * qué incluye, detalles de la garantía…). Vienen en el detalle de la oferta; sin notas no se pinta.
 * @param {{ offer?: { offerId: string, store: { name: string } }, showStore?: boolean }} props
 */
export default function OfferNotes({ offer, showStore = false }) {
  const detail = useOfferDetail(offer?.offerId);
  const text = detail.data?.description?.trim();
  if (!offer || !text) return null;
  return (
    <section
      aria-label="Notas del vendedor"
      className="space-y-space-xs rounded-xl bg-surface-container p-space-sm"
    >
      <h2 className="text-[10px] font-semibold uppercase tracking-wider text-outline">
        {showStore ? `Notas de ${offer.store.name}` : 'Notas del vendedor'}
      </h2>
      <p className="whitespace-pre-line wrap-break-word text-body-sm text-on-surface">{text}</p>
    </section>
  );
}
