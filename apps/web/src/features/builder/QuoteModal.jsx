import { printPage } from '../../shared/lib/print.js';
import Dialog from '../../shared/ui/Dialog.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import QuoteSheet from './QuoteSheet.jsx';

const TITLE_ID = 'cotizacion-titulo';

const actionClass =
  'flex h-14 items-center justify-center gap-2 rounded-xl px-space-lg text-label-md transition-colors';

/**
 * Vista previa de la cotización formal. "Imprimir" y "Guardar PDF" abren el diálogo de impresión
 * del navegador (desde ahí se guarda como PDF). Lo que sale en papel es la misma hoja, que monta el
 * asistente aparte (PrintOnly) para no depender de que este diálogo esté abierto.
 * @param {{ open: boolean, onClose: () => void, parts: Record<string, any>, analysis: ReturnType<typeof import('./analysis.js').analyzeBuild> }} props
 */
export default function QuoteModal({ open, onClose, parts, analysis }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy={TITLE_ID}>
      <div className="space-y-6 p-5 sm:p-8">
        <div className="flex items-center justify-between gap-space-sm">
          <div className="flex items-center gap-2">
            <Icon name="receipt_long" className="text-[24px] text-primary" />
            <h2 id={TITLE_ID} className="text-headline-sm text-on-surface">
              Previsualización de cotización formal
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cotización"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface text-outline transition-colors hover:bg-surface-variant hover:text-on-surface"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <QuoteSheet parts={parts} analysis={analysis} />

        <div className="flex flex-col items-stretch justify-end gap-space-sm sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={printPage}
            className={`${actionClass} bg-surface text-on-surface hover:bg-surface-variant`}
          >
            <Icon name="print" className="text-[18px]" />
            Imprimir cotización
          </button>
          <button
            type="button"
            onClick={printPage}
            title="En el diálogo de impresión elige «Guardar como PDF»"
            className={`${actionClass} bg-primary-container text-on-primary-container hover:bg-primary-container/90`}
          >
            <Icon name="file_download" className="text-[18px]" />
            Guardar PDF
          </button>
        </div>
      </div>
    </Dialog>
  );
}
