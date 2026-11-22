import { useRef, useState } from 'react';
import { ApiError, getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import Icon from '../../shared/ui/Icon.jsx';
import StoreAvatar from '../../shared/ui/StoreAvatar.jsx';
import { useChangeLogo, useRemoveLogo } from './queries.js';

const TYPES = ['image/jpeg', 'image/png'];
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Logotipo de la tienda: vista previa, "Cambiar logo" (JPG o PNG de hasta 5 MB) y "Quitar logo".
 * Se guarda al elegir el archivo, sin pasar por "Guardar cambios".
 * @param {{ store: { tradeName: string, logoUrl: string | null }, userId?: string }} props
 */
export default function LogoPicker({ store, userId }) {
  const input = useRef(null);
  const [error, setError] = useState(null);
  const change = useChangeLogo(userId);
  const remove = useRemoveLogo(userId);
  const busy = change.isPending || remove.isPending;

  const fail = (caught) =>
    setError(caught instanceof ApiError ? caught.userMessage : getErrorMessage(caught));

  const pick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('El logo debe ser una imagen JPG o PNG.');
    if (file.size > MAX_BYTES)
      return setError('El logo pesa más de 5 MB. Elige una imagen más liviana.');
    setError(null);
    change.mutate(file, {
      onSuccess: () => notify({ message: 'Logo actualizado.' }),
      onError: fail,
    });
  };

  const clear = () => {
    setError(null);
    remove.mutate(undefined, {
      onSuccess: () => notify({ message: 'Logo quitado.' }),
      onError: fail,
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-space-md rounded-2xl bg-surface p-space-md">
      <StoreAvatar
        name={store.tradeName}
        logoUrl={store.logoUrl}
        className="h-20 w-20 rounded-2xl bg-surface-container text-headline-sm"
      />
      <div className="space-y-space-xs">
        <p className="text-label-md text-on-surface">Logotipo</p>
        <div className="flex flex-wrap gap-space-xs">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-outline-variant px-4 text-label-md text-on-surface transition-colors hover:bg-surface-variant disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name="upload" className="text-[18px]" />
            {change.isPending ? 'Subiendo…' : store.logoUrl ? 'Cambiar logo' : 'Subir logo'}
          </button>
          {store.logoUrl && (
            <button
              type="button"
              onClick={clear}
              disabled={busy}
              className="min-h-11 rounded-xl px-4 text-label-md text-on-surface-variant transition-colors hover:bg-surface-variant hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-60"
            >
              Quitar logo
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          onChange={pick}
          aria-label="Archivo del logo"
          className="sr-only"
          tabIndex={-1}
        />
        <p className="text-body-sm text-outline">JPG o PNG de hasta 5 MB. Se ve en tu perfil.</p>
        {error && (
          <p role="alert" className="flex items-start gap-1 text-body-sm text-incompatible">
            <Icon name="error" className="mt-0.5 text-[16px]" />
            <span>{error}</span>
          </p>
        )}
      </div>
    </div>
  );
}
