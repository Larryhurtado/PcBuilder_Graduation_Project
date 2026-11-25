import { useMemo } from 'react';
import { PLATFORM_NAME } from '../../shared/config.js';
import { formatCOP } from '../../shared/lib/format.js';
import { specLine } from '../../shared/lib/specs.js';
import Icon from '../../shared/ui/Icon.jsx';
import { SLOTS } from './slots.js';

const dateFormat = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
});

/**
 * Hoja de la cotización formal: fondo blanco y texto oscuro, lista para verse en pantalla y para
 * imprimirse. `name` (opcional) agrega el nombre del armado bajo el título.
 * @param {{ parts: Record<string, any>, analysis: ReturnType<typeof import('./analysis.js').analyzeBuild>, name?: string }} props
 */
export default function QuoteSheet({ parts, analysis, name }) {
  const generatedAt = useMemo(() => dateFormat.format(new Date()), []);
  const { failures, total } = analysis;

  return (
    <div className="space-y-6 rounded-2xl bg-white p-5 font-sans text-[#1F1D23] sm:p-8">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xl font-bold tracking-tight text-gray-900">{PLATFORM_NAME} Colombia</p>
          <p className="mt-1 text-xs text-gray-600">
            Reporte técnico de especificaciones y cotización multitienda
          </p>
          {name && (
            <p className="mt-1 text-xs text-gray-700">
              Armado: <strong className="text-gray-900">{name}</strong>
            </p>
          )}
        </div>
        <div className="space-y-0.5 text-xs text-gray-700 sm:text-right">
          <p>
            Fecha: <strong className="text-gray-900">{generatedAt}</strong>
          </p>
          <p>
            Validez:{' '}
            <strong className="text-gray-900">Sujeto a stock y precio de cada tienda</strong>
          </p>
        </div>
      </div>

      {failures.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-800">
          <Icon name="warning" className="text-[18px] text-red-600" />
          <div>
            <strong>ADVERTENCIA TÉCNICA:</strong>
            <ul className="mt-1 list-disc pl-4">
              {failures.map((failure) => (
                <li key={failure.code}>{failure.message}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <table className="w-full border-collapse text-left text-xs">
        <caption className="sr-only">Piezas del armado con su comercio y precio</caption>
        <thead>
          <tr className="bg-gray-100 uppercase text-gray-700">
            <th scope="col" className="hidden p-2 font-semibold sm:table-cell print:table-cell">
              Ranura
            </th>
            <th scope="col" className="p-2 font-semibold">
              Componente
            </th>
            <th scope="col" className="hidden p-2 font-semibold md:table-cell print:table-cell">
              Especificación clave
            </th>
            <th scope="col" className="hidden p-2 font-semibold sm:table-cell print:table-cell">
              Comercio
            </th>
            <th scope="col" className="p-2 text-right font-semibold">
              Precio COP
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 text-gray-800">
          {SLOTS.map((slot) => {
            const offer = parts[slot.category];
            const conflict = analysis.bySlot[slot.category]?.status === 'fail';
            if (!offer) {
              return (
                <tr key={slot.category} className="text-gray-500">
                  <th
                    scope="row"
                    className="hidden p-2 text-left font-medium uppercase sm:table-cell print:table-cell"
                  >
                    {slot.short}
                  </th>
                  <td className="p-2 italic">
                    <span className="block text-[11px] font-medium uppercase not-italic sm:hidden print:hidden">
                      {slot.short}
                    </span>
                    Pendiente de selección
                  </td>
                  <td className="hidden p-2 md:table-cell print:table-cell" />
                  <td className="hidden p-2 sm:table-cell print:table-cell" />
                  <td className="p-2 text-right">—</td>
                </tr>
              );
            }
            return (
              <tr key={slot.category} className={conflict ? 'bg-red-50 text-red-800' : ''}>
                <th
                  scope="row"
                  className={`hidden p-2 text-left font-medium uppercase sm:table-cell print:table-cell ${conflict ? 'text-red-700' : 'text-gray-600'}`}
                >
                  {slot.short}
                </th>
                <td className="p-2 font-semibold">
                  <span
                    className={`block text-[11px] font-medium uppercase sm:hidden print:hidden ${conflict ? 'text-red-700' : 'text-gray-600'}`}
                  >
                    {slot.short}
                  </span>
                  {offer.component.displayName}
                  <span className="mt-0.5 block text-[11px] font-normal text-gray-600 sm:hidden print:hidden">
                    {offer.store.name} · {offer.store.city}
                  </span>
                </td>
                <td className="tnum hidden p-2 md:table-cell print:table-cell">
                  {specLine(slot.category, offer.component.specs)}
                </td>
                <td className="hidden p-2 sm:table-cell print:table-cell">
                  {offer.store.name} ({offer.store.city})
                </td>
                <td className="tnum whitespace-nowrap p-2 text-right font-semibold">
                  {formatCOP(offer.priceCop)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-gray-100 font-semibold text-gray-900">
            {/* El pie ocupa todas las columnas visibles: 1 en móvil, 3 desde sm y 4 desde md o al imprimir */}
            <td
              className="p-2.5 text-right text-[11px] uppercase tracking-wider sm:hidden print:hidden"
              colSpan={1}
            >
              Total estimado de componentes:
            </td>
            <td
              className="p-2.5 text-right text-[11px] uppercase tracking-wider hidden sm:table-cell md:hidden print:hidden"
              colSpan={3}
            >
              Total estimado de componentes:
            </td>
            <td
              className="p-2.5 text-right text-[11px] uppercase tracking-wider hidden md:table-cell print:table-cell"
              colSpan={4}
            >
              Total estimado de componentes:
            </td>
            <td className="tnum whitespace-nowrap p-2.5 text-right text-sm">{formatCOP(total)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="flex flex-col justify-between gap-2 border-t border-gray-200 pt-2 text-[11px] text-gray-600 sm:flex-row">
        <span>
          Generado con {PLATFORM_NAME} Colombia · Herramienta educativa sin fines comerciales
        </span>
        <span>Confirma la disponibilidad con cada tienda por WhatsApp antes de comprar.</span>
      </div>
    </div>
  );
}
