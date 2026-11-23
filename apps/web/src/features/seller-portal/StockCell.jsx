import { useEffect, useRef, useState } from 'react';
import { ApiError, getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import Icon from '../../shared/ui/Icon.jsx';
import { STOCK_MAX, parseStock } from './publish.js';

/** Espera tras el último toque en − o + antes de guardar: varios toques seguidos son un solo cambio. */
export const STOCK_DEBOUNCE_MS = 400;

const stepButton =
  'flex h-11 w-11 items-center justify-center rounded-lg bg-surface text-on-surface transition-colors hover:bg-surface-variant disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface motion-reduce:transition-none';

const message = (cause) => (cause instanceof ApiError ? cause.userMessage : getErrorMessage(cause));

/**
 * Existencias de una oferta con cambio rápido, para anotar una venta de un toque: `−` y `+` suman o
 * restan 1 (varios toques seguidos se guardan juntos), tocar el número permite escribir otro y
 * cada cambio avisa con "Deshacer". Una oferta sin control de existencias ofrece "Controlar stock".
 * Al guardar, la API avisa sola si queda poco o se agota.
 * @param {{ offer: { stock?: number | null, component: { displayName: string } }, canEdit: boolean, onSave: (stock: number | null) => Promise<unknown> }} props
 */
export default function StockCell({ offer, canEdit, onSave }) {
  const name = offer.component.displayName;
  const saved = offer.stock ?? null;

  // El número que se ve mientras hay un cambio sin guardar o guardándose
  const [shown, setShown] = useState(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef(null);
  const latest = useRef(null); // lo último que pidió el vendedor
  const base = useRef(null); // cómo estaba antes de este cambio (para "Deshacer")
  const busy = useRef(false);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const value = shown ?? saved;

  const announce = (from, to) => {
    const text =
      from === null
        ? `Control de existencias activado: ${to} unidades.`
        : to === null
          ? 'Control de existencias quitado.'
          : `${name}: existencias ${from} → ${to}.`;
    notify({
      message: text,
      action: {
        label: 'Deshacer',
        onClick: () =>
          onSaveRef
            .current(from)
            .catch((cause) => notify({ tone: 'error', message: message(cause) })),
      },
    });
  };

  const flush = async () => {
    if (busy.current) {
      // Ya hay un guardado en curso: se vuelve a intentar cuando termine
      timer.current = setTimeout(flush, STOCK_DEBOUNCE_MS);
      return;
    }
    const target = latest.current;
    const from = base.current;
    if (target === null && from === null) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSaveRef.current(target);
      announce(from, target);
      if (latest.current === target) {
        latest.current = null;
        base.current = null;
        setShown(null);
      } else {
        // Hubo más toques mientras guardaba: el nuevo cambio parte de lo recién guardado
        base.current = target;
      }
    } catch (cause) {
      latest.current = null;
      base.current = null;
      setShown(null);
      setError(message(cause));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const change = (next) => {
    if (base.current === null && latest.current === null) base.current = saved;
    latest.current = next;
    setShown(next);
    setError(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, STOCK_DEBOUNCE_MS);
  };

  const step = (delta) => change(Math.min(STOCK_MAX, Math.max(0, value + delta)));

  const startEditing = () => {
    setText(value === null ? '' : String(value));
    setError(null);
    setEditing(true);
  };
  const cancel = () => {
    setEditing(false);
    setError(null);
  };
  const commit = (next) => {
    if (next === undefined) {
      setError('Un entero de 0 a 1.000.000');
      return;
    }
    setEditing(false);
    if (next === value) return;
    change(next);
    // Un número escrito se guarda de inmediato, sin esperar más toques
    clearTimeout(timer.current);
    flush();
  };

  if (editing) {
    const initial = value === null;
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-1">
          <input
            autoFocus
            inputMode="numeric"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commit(parseStock(text) ?? undefined);
              }
              if (event.key === 'Escape') cancel();
            }}
            aria-label={
              initial ? `Existencias iniciales de ${name}` : `Nuevas existencias de ${name}`
            }
            aria-invalid={Boolean(error)}
            placeholder={initial ? 'Unidades' : 'Sin control'}
            className="tnum h-11 w-28 rounded-lg border border-primary-container bg-surface px-3 text-label-md text-on-surface focus:outline-none focus:ring-3 focus:ring-primary-container/25"
          />
          <button
            type="button"
            onClick={() => commit(parseStock(text) ?? undefined)}
            aria-label={`Guardar las existencias de ${name}`}
            className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-container text-on-primary-container"
          >
            <Icon name="check" className="text-[18px]" />
          </button>
          <button
            type="button"
            onClick={cancel}
            aria-label="Cancelar la edición de las existencias"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-outline hover:bg-surface hover:text-on-surface"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>
        {!initial && (
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              change(null);
              clearTimeout(timer.current);
              flush();
            }}
            className="min-h-11 text-body-sm text-primary hover:underline"
          >
            Dejar de controlar existencias
          </button>
        )}
        {error && (
          <p role="alert" className="max-w-56 text-body-sm text-incompatible">
            {error}
          </p>
        )}
      </div>
    );
  }

  if (value === null) {
    return (
      <div className="flex flex-wrap items-center gap-x-space-xs gap-y-1">
        <span className="text-body-sm text-outline">Sin control de existencias</span>
        <button
          type="button"
          onClick={startEditing}
          disabled={!canEdit || saving}
          aria-label={`Controlar las existencias de ${name}`}
          title={canEdit ? undefined : 'Disponible cuando tu negocio esté verificado'}
          className="min-h-11 rounded-lg px-2 text-label-md text-primary transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
        >
          Controlar stock
        </button>
        {error && (
          <p role="alert" className="w-full text-body-sm text-incompatible">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={!canEdit || value <= 0}
          aria-label={`Restar 1 a las existencias de ${name}`}
          title={canEdit ? 'Vendí 1' : 'Disponible cuando tu negocio esté verificado'}
          className={stepButton}
        >
          <Icon name="remove" className="text-[18px]" />
        </button>
        <button
          type="button"
          onClick={startEditing}
          disabled={!canEdit}
          aria-label={`Existencias de ${name}: ${value}. Cambiar`}
          title="Escribir otra cantidad"
          className={`tnum min-h-11 min-w-12 rounded-lg px-2 text-label-md hover:bg-surface disabled:cursor-not-allowed ${
            value === 0 ? 'text-incompatible' : 'text-on-surface'
          }`}
        >
          {value}
          <span className="sr-only"> en existencias</span>
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!canEdit || value >= STOCK_MAX}
          aria-label={`Sumar 1 a las existencias de ${name}`}
          title={canEdit ? 'Repuse 1' : 'Disponible cuando tu negocio esté verificado'}
          className={stepButton}
        >
          <Icon name="add" className="text-[18px]" />
        </button>
        <span className="text-body-sm text-outline" aria-live="polite">
          {saving ? 'Guardando…' : 'en existencias'}
        </span>
      </div>
      {error && (
        <p role="alert" className="max-w-56 text-body-sm text-incompatible">
          {error}
        </p>
      )}
    </div>
  );
}
