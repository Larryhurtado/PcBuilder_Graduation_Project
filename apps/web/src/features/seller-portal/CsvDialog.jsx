import { useRef, useState } from 'react';
import { getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import Dialog from '../../shared/ui/Dialog.jsx';
import Icon from '../../shared/ui/Icon.jsx';
import { describeImportError, exportFileName, fileProblem, withBom } from './csv.js';
import { useExportCsv, useImportCsv } from './queries.js';

const TITLE_ID = 'csv-titulo';

const button =
  'flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-label-md transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const primary = `${button} bg-primary-container text-on-primary-container hover:bg-primary-container/90`;
const secondary = `${button} border border-outline-variant text-on-surface hover:bg-surface-variant`;

/** Baja un texto como archivo, sin salir de la página. */
function download(text, fileName) {
  const url = URL.createObjectURL(new Blob([withBom(text)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Carga masiva del inventario: exporta todas las ofertas a un CSV para editarlas en Excel e importa
 * el archivo de vuelta. Antes de guardar, la API lo revisa (`dryRun`) y aquí se muestra cuántas
 * ofertas se crearán o se actualizarán, o los errores por fila; es todo o nada.
 * @param {{ open: boolean, onClose: () => void, userId?: string, canImport: boolean }} props
 */
export default function CsvDialog({ open, onClose, userId, canImport }) {
  const input = useRef(null);
  const exporter = useExportCsv();
  const importer = useImportCsv(userId);
  const [exportError, setExportError] = useState(null);
  // checked: lo que dijo la revisión del archivo elegido
  const [picked, setPicked] = useState(null);

  const close = () => {
    setPicked(null);
    setExportError(null);
    onClose();
  };

  const handleExport = () => {
    setExportError(null);
    exporter.mutate(undefined, {
      onSuccess: (text) => download(text, exportFileName()),
      onError: (error) => setExportError(getErrorMessage(error)),
    });
  };

  const handlePick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) {
      setPicked({ name: file.name, state: 'error', message: problem, rows: [] });
      return;
    }
    const text = await file.text();
    setPicked({ name: file.name, state: 'checking', text });
    importer.mutate(
      { text, dryRun: true },
      {
        onSuccess: (result) => setPicked({ name: file.name, state: 'ready', text, result }),
        onError: (error) =>
          setPicked({ name: file.name, state: 'error', ...describeImportError(error) }),
      },
    );
  };

  const handleImport = () => {
    importer.mutate(
      { text: picked.text, dryRun: false },
      {
        onSuccess: (result) => {
          notify({
            message: `Inventario actualizado: ${result.created} ${result.created === 1 ? 'nueva' : 'nuevas'} y ${result.updated} ${result.updated === 1 ? 'modificada' : 'modificadas'}.`,
          });
          close();
        },
        onError: (error) =>
          setPicked({ name: picked.name, state: 'error', ...describeImportError(error) }),
      },
    );
  };

  return (
    <Dialog open={open} onClose={close} labelledBy={TITLE_ID} className="max-w-2xl!">
      <div className="space-y-space-lg p-space-lg">
        <div className="flex items-start justify-between gap-space-sm">
          <div className="space-y-1">
            <h2 id={TITLE_ID} className="text-headline-sm text-on-surface">
              Carga masiva de inventario (CSV)
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Descarga tu inventario, edítalo en Excel y súbelo de vuelta para actualizar precios,
              existencias y estados de muchas ofertas a la vez.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar carga masiva"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-outline transition-colors hover:bg-surface-variant hover:text-on-surface"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <section
          aria-labelledby="csv-exportar"
          className="space-y-space-sm rounded-2xl bg-surface p-space-md"
        >
          <h3 id="csv-exportar" className="text-label-md text-on-surface">
            1. Descargar tu inventario
          </h3>
          <p className="text-body-sm text-on-surface-variant">
            El archivo trae una fila por oferta. Si aún no tienes ofertas, trae solo los títulos de
            las columnas.
          </p>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporter.isPending}
            className={secondary}
          >
            <Icon name="download" className="text-[18px]" />
            {exporter.isPending ? 'Preparando…' : 'Descargar CSV'}
          </button>
          {exportError && (
            <p role="alert" className="flex items-start gap-1 text-body-sm text-incompatible">
              <Icon name="error" className="mt-0.5 text-[16px]" />
              <span>{exportError}</span>
            </p>
          )}
        </section>

        <section
          aria-labelledby="csv-importar"
          className="space-y-space-sm rounded-2xl bg-surface p-space-md"
        >
          <h3 id="csv-importar" className="text-label-md text-on-surface">
            2. Subir el archivo editado
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-on-surface-variant">
            <li>
              Cambia solo{' '}
              <strong className="font-semibold text-on-surface">
                condition, priceCop, warrantyMonths, stock, sku, status
              </strong>{' '}
              y <strong className="font-semibold text-on-surface">description</strong>. Las columnas
              product, brand y category son solo informativas.
            </li>
            <li>
              Una fila con el mismo producto y estado (nuevo o usado) que una oferta tuya la{' '}
              <strong className="font-semibold text-on-surface">actualiza</strong>; si no existe, la
              crea.
            </li>
            <li>
              Para ofrecer un producto nuevo usa{' '}
              <strong className="font-semibold text-on-surface">Publicar producto</strong>: el CSV
              necesita su identificador interno (componentId).
            </li>
            <li>Máximo 500 filas y 1 MB. Si una fila tiene errores no se guarda ninguna.</li>
          </ul>
          {!canImport && (
            <p role="note" className="text-body-sm text-unverifiable">
              Importar exige un negocio verificado. Mientras tanto puedes descargar tu inventario.
            </p>
          )}
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={!canImport || picked?.state === 'checking' || importer.isPending}
            className={secondary}
          >
            <Icon name="upload_file" className="text-[18px]" />
            {picked ? 'Elegir otro archivo' : 'Elegir archivo CSV'}
          </button>
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            onChange={handlePick}
            aria-label="Archivo CSV"
            className="sr-only"
            tabIndex={-1}
          />

          {picked?.state === 'checking' && (
            <p role="status" className="text-body-sm text-on-surface-variant">
              Revisando {picked.name}…
            </p>
          )}

          {picked?.state === 'ready' && (
            <div className="space-y-space-sm">
              <p role="status" className="flex items-start gap-2 text-body-md text-on-surface">
                <Icon name="check_circle" className="mt-0.5 text-[20px] text-compatible" />
                <span>
                  {picked.result.created + picked.result.updated === 0 ? (
                    <>
                      {picked.name} no trae cambios:{' '}
                      {picked.result.total === 1
                        ? 'su única fila coincide'
                        : `sus ${picked.result.total} filas coinciden`}{' '}
                      con tu inventario.
                    </>
                  ) : (
                    <>
                      {picked.name} está listo: {picked.result.total}{' '}
                      {picked.result.total === 1 ? 'fila' : 'filas'}.{' '}
                      <strong className="font-semibold">{picked.result.created}</strong>{' '}
                      {picked.result.created === 1 ? 'oferta nueva' : 'ofertas nuevas'},{' '}
                      <strong className="font-semibold">{picked.result.updated}</strong> con cambios
                      y <strong className="font-semibold">{picked.result.unchanged}</strong> sin
                      cambios.
                    </>
                  )}
                </span>
              </p>
              <button
                type="button"
                onClick={handleImport}
                disabled={importer.isPending || picked.result.created + picked.result.updated === 0}
                className={primary}
              >
                {importer.isPending
                  ? 'Importando…'
                  : picked.result.created + picked.result.updated === 0
                    ? 'Sin cambios que importar'
                    : 'Importar al inventario'}
              </button>
            </div>
          )}

          {picked?.state === 'error' && (
            <div className="space-y-space-xs">
              <p role="alert" className="flex items-start gap-2 text-body-md text-on-surface">
                <Icon name="error" className="mt-0.5 text-[20px] text-incompatible" />
                <span>{picked.message}</span>
              </p>
              {picked.rows.length > 0 && (
                <div className="max-h-64 overflow-auto rounded-xl border border-outline-variant">
                  <table className="w-full text-left text-body-sm">
                    <caption className="sr-only">Errores del archivo, por fila</caption>
                    <thead className="sticky top-0 bg-surface-container text-label-sm text-outline">
                      <tr>
                        <th scope="col" className="px-3 py-2">
                          Fila
                        </th>
                        <th scope="col" className="px-3 py-2">
                          Columna
                        </th>
                        <th scope="col" className="px-3 py-2">
                          Problema
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {picked.rows.map((row, index) => (
                        <tr
                          key={`${row.line}-${row.column}-${index}`}
                          className="border-t border-outline-variant/50"
                        >
                          <td className="tnum px-3 py-2 text-on-surface">{row.line}</td>
                          <td className="px-3 py-2 text-on-surface-variant">{row.column || '—'}</td>
                          <td className="px-3 py-2 text-on-surface">{row.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}
