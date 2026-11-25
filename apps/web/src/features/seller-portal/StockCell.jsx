import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import Icon from '../../shared/ui/Icon.jsx';
import { STOCK_MAX, parseStock } from './publish.js';

const stepButton =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface text-on-surface transition-colors hover:bg-surface-variant disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface motion-reduce:transition-none';

const PANEL_WIDTH = 288;
const SPACE_BELOW = 300;

const errorText = (cause) =>
  cause instanceof ApiError ? cause.userMessage : getErrorMessage(cause);

/** Dónde poner el panel junto al botón (en pantallas grandes): debajo, o encima si no cabe. */
function placeNear(rect) {
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - 8));
  return window.innerHeight - rect.bottom < SPACE_BELOW
    ? { left, bottom: window.innerHeight - rect.top + 8 }
    : { left, top: rect.bottom + 8 };
}

/**
 * Existencias de una oferta: una línea discreta ("5 en existencias ✎") que abre un panel pequeño
 * anclado con `−`, el número editable, `+` y "Guardar". En el celular el panel sube como una hoja
 * desde abajo. Un cambio avisa con "Deshacer"; al guardar, la API avisa sola si queda poco o se
 * agota. Una oferta sin control de existencias ofrece activarlo con las unidades iniciales.
 * @param {{ offer: { stock?: number | null, component: { displayName: string } }, canEdit: boolean, onSave: (stock: number | null) => Promise<unknown> }} props
 */
export default function StockCell({ offer, canEdit, onSave }) {
  const name = offer.component.displayName;
  const saved = offer.stock ?? null;
  const controlled = saved !== null;

  const panelId = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [place, setPlace] = useState({});

  const next = parseStock(text);
  const changed = next !== undefined && next !== saved;
  // Sin control, el campo vacío no activa nada: hay que escribir las unidades
  const canSave = controlled ? changed : next !== undefined && next !== null;

  const close = (restoreFocus = true) => {
    setOpen(false);
    setError(null);
    if (restoreFocus) trigger.current?.focus();
  };

  const toggle = () => {
    if (open) return close(false);
    setText(controlled ? String(saved) : '');
    setError(null);
    setPlace(placeNear(trigger.current.getBoundingClientRect()));
    setOpen(true);
  };

  // Escape, clic fuera y (en pantalla grande) desplazarse cierran el panel
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (panel.current?.contains(event.target) || trigger.current?.contains(event.target)) return;
      setOpen(false);
      setError(null);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      setError(null);
      trigger.current?.focus();
    };
    const onScroll = () => {
      if (window.matchMedia?.('(min-width: 1024px)').matches) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const step = (delta) => {
    const base = next ?? 0;
    setText(String(Math.min(STOCK_MAX, Math.max(0, base + delta))));
    setError(null);
  };

  /** Guarda `value` y avisa con "Deshacer" (que devuelve el valor anterior). */
  const save = async (value) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(value);
      notify({
        message:
          saved === null
            ? `Control de existencias activado: ${value} unidades.`
            : value === null
              ? 'Control de existencias quitado.'
              : `${name}: existencias ${saved} → ${value}.`,
        action: {
          label: 'Deshacer',
          onClick: () =>
            onSave(saved).catch((cause) => notify({ tone: 'error', message: errorText(cause) })),
        },
      });
      setOpen(false);
      trigger.current?.focus();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSaving(false);
    }
  };

  const submit = (event) => {
    event?.preventDefault();
    if (next === undefined) {
      setError('Un entero de 0 a 1.000.000');
      return;
    }
    if (!canSave || saving) return;
    save(next);
  };

  const onInputKeyDown = (event) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      step(-1);
    }
  };

  const shown = controlled ? saved.toLocaleString('es-CO') : '';
  const label = controlled ? `${shown} en existencias` : 'Sin control de existencias';

  return (
    <div className="inline-flex">
      <button
        ref={trigger}
        type="button"
        onClick={toggle}
        disabled={!canEdit}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={
          // El nombre empieza por el texto que se ve ("5 en existencias"), para el control por voz
          controlled
            ? `${shown} en existencias de ${name}. Cambiar`
            : `Sin control de existencias de ${name}. Controlar`
        }
        title={canEdit ? undefined : 'Disponible cuando tu negocio esté verificado'}
        className={`tnum -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-body-sm transition-colors hover:bg-surface hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent aria-expanded:bg-surface ${
          saved === 0 ? 'text-incompatible' : 'text-on-surface-variant'
        }`}
      >
        <span aria-hidden="true">{label}</span>
        <Icon name="edit" className="text-[14px] text-outline" />
      </button>

      {open &&
        createPortal(
          <>
            <div aria-hidden="true" className="fixed inset-0 z-[60] bg-black/40 lg:hidden" />
            <div
              ref={panel}
              id={panelId}
              role="dialog"
              aria-label={`Existencias de ${name}`}
              style={{
                '--stock-left': `${place.left ?? 0}px`,
                '--stock-top': place.top === undefined ? 'auto' : `${place.top}px`,
                '--stock-bottom': place.bottom === undefined ? 'auto' : `${place.bottom}px`,
              }}
              className="fixed inset-x-0 bottom-0 z-[61] space-y-space-sm rounded-t-2xl border border-outline-variant bg-surface-container-high p-space-md shadow-[0_8px_24px_rgba(0,0,0,0.45)] lg:inset-x-auto lg:bottom-[var(--stock-bottom)] lg:left-[var(--stock-left)] lg:top-[var(--stock-top)] lg:w-72 lg:rounded-2xl"
            >
              <form onSubmit={submit} className="space-y-space-sm">
                <div className="space-y-0.5">
                  <p className="truncate text-label-md text-on-surface" title={name}>
                    {controlled ? 'Existencias' : 'Controlar existencias'}
                  </p>
                  <p className="truncate text-body-sm text-outline" title={name}>
                    {name}
                  </p>
                </div>

                <div className="flex items-center gap-space-xs">
                  {controlled && (
                    <button
                      type="button"
                      onClick={() => step(-1)}
                      disabled={saving || (next ?? 0) <= 0}
                      aria-label="Restar 1"
                      title="Vendí 1"
                      className={stepButton}
                    >
                      <Icon name="remove" className="text-[20px]" />
                    </button>
                  )}
                  <input
                    autoFocus
                    inputMode="numeric"
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setError(null);
                    }}
                    onKeyDown={onInputKeyDown}
                    disabled={saving}
                    aria-label={
                      controlled
                        ? `Nuevas existencias de ${name}`
                        : `Existencias iniciales de ${name}`
                    }
                    aria-invalid={Boolean(error) || next === undefined}
                    placeholder={controlled ? undefined : 'Unidades'}
                    className="tnum h-12 min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface px-3 text-center text-headline-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-3 focus:ring-primary-container/25"
                  />
                  {controlled && (
                    <button
                      type="button"
                      onClick={() => step(1)}
                      disabled={saving || (next ?? 0) >= STOCK_MAX}
                      aria-label="Sumar 1"
                      title="Repuse 1"
                      className={stepButton}
                    >
                      <Icon name="add" className="text-[20px]" />
                    </button>
                  )}
                </div>

                {error && (
                  <p role="alert" className="text-body-sm text-incompatible">
                    {error}
                  </p>
                )}

                <div className="flex gap-space-xs">
                  <button
                    type="button"
                    onClick={() => close()}
                    disabled={saving}
                    className="h-12 flex-1 rounded-xl border border-outline-variant text-label-md text-on-surface transition-colors hover:bg-surface-variant disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    // Con un valor inválido queda activo: así Enter o el clic explican qué corregir
                    disabled={(!canSave && next !== undefined) || saving}
                    className="h-12 flex-1 rounded-xl bg-primary-container text-label-md text-on-primary-container transition-colors hover:bg-primary-container/90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving ? 'Guardando…' : controlled ? 'Guardar' : 'Activar control'}
                  </button>
                </div>

                {controlled && (
                  <button
                    type="button"
                    onClick={() => save(null)}
                    disabled={saving}
                    className="min-h-11 w-full text-body-sm text-primary hover:underline disabled:opacity-60"
                  >
                    Dejar de controlar existencias
                  </button>
                )}
              </form>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
