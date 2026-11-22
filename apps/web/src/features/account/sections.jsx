import { changePasswordBodySchema, preferredCities, updateMeBodySchema } from '@hw/contracts';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import { changePassword, deleteAccount, updateProfile } from '../../shared/session/actions.js';
import ConfirmDialog from '../../shared/ui/ConfirmDialog.jsx';
import Icon from '../../shared/ui/Icon.jsx';

const inputClass =
  'h-12 w-full rounded-xl border border-outline-variant bg-surface px-3 text-body-md text-on-surface disabled:cursor-not-allowed disabled:opacity-70';
const invalidClass = 'border-incompatible';
const secondaryButton =
  'flex h-14 items-center justify-center gap-2 rounded-xl border border-outline-variant px-5 text-label-md text-on-surface transition-colors hover:bg-surface-variant disabled:cursor-not-allowed disabled:opacity-60';

function Section({ id, icon, title, description, children }) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-space-md rounded-2xl bg-surface-container p-space-md md:p-space-lg"
    >
      <div className="space-y-1">
        <h2 id={id} className="flex items-center gap-2 text-headline-sm text-on-surface">
          <Icon name={icon} className="text-[22px] text-primary" />
          {title}
        </h2>
        <p className="max-w-xl text-body-sm text-on-surface-variant">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, tag, error, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-space-sm">
        <label htmlFor={id} className="text-label-md text-on-surface">
          {label}
        </label>
        {tag && (
          <span className="rounded bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-outline">
            {tag}
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1 text-body-sm text-incompatible">
          <Icon name="error" className="mt-0.5 text-[16px]" />
          <span>{error}</span>
        </p>
      ) : (
        hint && <p className="text-body-sm text-outline">{hint}</p>
      )}
    </div>
  );
}

/** Aviso de un error del servidor dentro de un formulario. */
function FormError({ children }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-space-xs rounded-xl bg-[color-mix(in_srgb,var(--color-incompatible)_10%,var(--color-surface-container))] p-space-sm text-body-sm text-on-surface"
    >
      <Icon name="error" className="mt-0.5 text-[18px] text-incompatible" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Datos de la cuenta. El nombre y la ciudad preferida se editan con PATCH /me (solo se envía lo que
 * cambió); el correo es de solo lectura. Las alertas de precio todavía no existen en la API y se ven
 * deshabilitadas.
 * @param {{ user: { email: string, fullName: string, preferredCity?: string | null } }} props
 */
export function ProfileSection({ user }) {
  const [name, setName] = useState(user.fullName);
  const [city, setCity] = useState(user.preferredCity ?? '');
  const [error, setError] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);
  const savedCity = user.preferredCity ?? '';
  const nameChanged = name.trim() !== user.fullName;
  const changed = nameChanged || city !== savedCity;

  async function submit(event) {
    event.preventDefault();
    setServerError(null);
    // Solo se envía lo que cambió (la API pide al menos un campo)
    const body = {};
    if (nameChanged) body.fullName = name;
    if (city !== savedCity) body.preferredCity = city || null;
    const parsed = updateMeBodySchema.safeParse(body);
    if (!parsed.success) {
      setError('Escribe tu nombre (entre 2 y 120 caracteres).');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await updateProfile(parsed.data);
      if (parsed.data.fullName) setName(parsed.data.fullName);
      notify({ message: 'Guardamos tus datos.', tone: 'success' });
    } catch (cause) {
      setServerError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      id="datos-perfil"
      icon="badge"
      title="Datos del perfil"
      description="Información de tu cuenta. Tu nombre aparece en los armados que guardes y compartas."
    >
      <form onSubmit={submit} noValidate className="space-y-space-md">
        <div className="grid gap-space-md md:grid-cols-2">
          <Field id="perfil-nombre" label="Nombre y apellido" error={error}>
            <input
              id="perfil-nombre"
              autoComplete="name"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'perfil-nombre-error' : undefined}
              className={`${inputClass} ${error ? invalidClass : ''}`}
            />
          </Field>
          <Field id="perfil-correo" label="Correo electrónico" tag="Solo lectura">
            <input
              id="perfil-correo"
              type="email"
              disabled
              className={inputClass}
              defaultValue={user.email}
            />
          </Field>
        </div>
        <Field
          id="perfil-ciudad"
          label="Ciudad preferida"
          hint="Para priorizar las tiendas de tu ciudad en los resultados."
        >
          <select
            id="perfil-ciudad"
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className={inputClass}
          >
            <option value="">Sin ciudad preferida</option>
            {preferredCities.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <fieldset disabled className="space-y-space-md">
          <legend className="sr-only">Alertas de precio (próximamente)</legend>
          <div className="flex items-start justify-between gap-space-md rounded-xl bg-surface p-space-sm">
            <div>
              <label htmlFor="perfil-alertas" className="text-label-md text-on-surface">
                Alertas de precio
              </label>
              <p className="text-body-sm text-on-surface-variant">
                Recibe un aviso cuando baje el precio de las piezas que guardaste.
              </p>
            </div>
            <span className="rounded bg-surface-container px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-outline">
              Próximamente
            </span>
            <input
              id="perfil-alertas"
              type="checkbox"
              role="switch"
              className="mt-1 h-5 w-9 shrink-0 cursor-not-allowed accent-primary-container opacity-70"
            />
          </div>
        </fieldset>
        <FormError>{serverError}</FormError>
        <div className="flex justify-end">
          <button type="submit" disabled={!changed || busy} className={secondaryButton}>
            <Icon name="save" className="text-[18px]" />
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </Section>
  );
}

/** Campo de contraseña con un ojo para ver lo que se escribe. */
function PasswordInput({ toggleName, className = '', ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-12`} />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${toggleName}`}
        aria-pressed={visible}
        className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-outline transition-colors hover:text-on-surface"
      >
        <Icon name={visible ? 'visibility_off' : 'visibility'} className="text-[20px]" />
      </button>
    </div>
  );
}

const emptyPasswords = { current: '', next: '', confirm: '' };

/** Cambio de contraseña (POST /me/password). Las demás sesiones se cierran en el servidor. */
export function SecuritySection() {
  const [values, setValues] = useState(emptyPasswords);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setValues((prev) => ({ ...prev, [key]: event.target.value }));
  const field = (key, id) => ({
    id,
    value: values[key],
    onChange: set(key),
    'aria-invalid': Boolean(errors[key]),
    'aria-describedby': errors[key] ? `${id}-error` : undefined,
    className: `${inputClass} ${errors[key] ? invalidClass : ''}`,
  });

  async function submit(event) {
    event.preventDefault();
    setServerError(null);
    const next = {};
    if (!values.current) next.current = 'Escribe tu contraseña actual.';
    const rules = changePasswordBodySchema.shape.newPassword.safeParse(values.next);
    if (!rules.success) {
      next.next = values.next
        ? 'La nueva contraseña debe tener entre 8 y 72 caracteres, con una letra y un número.'
        : 'Escribe la nueva contraseña.';
    }
    if (!values.confirm) next.confirm = 'Confirma la nueva contraseña.';
    else if (values.confirm !== values.next) next.confirm = 'Las contraseñas no coinciden.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      await changePassword({ currentPassword: values.current, newPassword: values.next });
      setValues(emptyPasswords);
      notify({ message: 'Actualizamos tu contraseña.', tone: 'success' });
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'INVALID_CREDENTIALS') {
        setErrors({ current: 'La contraseña actual no es correcta.' });
      } else {
        setServerError(getErrorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      id="seguridad"
      icon="key"
      title="Seguridad"
      description="Cambia la contraseña con la que ingresas a tu cuenta."
    >
      <form onSubmit={submit} noValidate className="space-y-space-md">
        <Field id="seguridad-actual" label="Contraseña actual" error={errors.current}>
          <PasswordInput
            toggleName="contraseña actual"
            autoComplete="current-password"
            {...field('current', 'seguridad-actual')}
          />
        </Field>
        <div className="grid gap-space-md md:grid-cols-2">
          <Field id="seguridad-nueva" label="Nueva contraseña" error={errors.next}>
            <PasswordInput
              toggleName="contraseña nueva"
              autoComplete="new-password"
              {...field('next', 'seguridad-nueva')}
            />
          </Field>
          <Field id="seguridad-confirmar" label="Confirmar nueva contraseña" error={errors.confirm}>
            <PasswordInput
              toggleName="confirmación de la contraseña nueva"
              autoComplete="new-password"
              {...field('confirm', 'seguridad-confirmar')}
            />
          </Field>
        </div>
        <p className="text-body-sm text-outline">
          Entre 8 y 72 caracteres, con al menos una letra y un número.
        </p>
        <FormError>{serverError}</FormError>
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className={secondaryButton}>
            <Icon name="lock_reset" className="text-[18px]" />
            {busy ? 'Actualizando…' : 'Actualizar contraseña'}
          </button>
        </div>
      </form>
    </Section>
  );
}

/** Mensaje de cada fallo al eliminar la cuenta (se decide por el código, no por el texto de la API). */
function deleteErrorMessage(cause) {
  if (cause instanceof ApiError) {
    if (cause.code === 'ROLE_FORBIDDEN') {
      return 'Las cuentas de vendedor se eliminan por medio de soporte.';
    }
    if (cause.code === 'INVALID_CREDENTIALS') return 'La contraseña no es correcta.';
  }
  return getErrorMessage(cause);
}

/** Eliminación de la cuenta (DELETE /me): pide la contraseña en una confirmación. */
export function DangerZone() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function close() {
    if (busy) return;
    setOpen(false);
    setPassword('');
    setError(null);
  }

  async function confirm() {
    if (!password) {
      setError('Escribe tu contraseña para confirmar.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteAccount({ password });
      navigate('/', { replace: true });
      notify({ message: 'Eliminamos tu cuenta.', tone: 'success' });
    } catch (cause) {
      setError(deleteErrorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="zona-critica"
      className="space-y-space-md rounded-2xl border border-incompatible/40 bg-[color-mix(in_srgb,var(--color-incompatible)_8%,var(--color-surface-container))] p-space-md md:p-space-lg"
    >
      <div className="space-y-1">
        <h2
          id="zona-critica"
          className="flex items-center gap-2 text-headline-sm text-incompatible"
        >
          <Icon name="warning" className="text-[22px]" />
          Eliminar cuenta
        </h2>
        <p className="max-w-2xl text-body-sm text-on-surface-variant">
          Podrás pedir la eliminación de tu cuenta y de tus datos personales (Ley 1581 de 2012).
          Esta acción no se podrá deshacer. Consulta la{' '}
          <Link to="/privacidad" className="text-primary underline">
            Política de Privacidad
          </Link>
          .
        </p>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-14 items-center justify-center gap-2 rounded-xl border border-incompatible px-5 text-label-md text-incompatible transition-colors hover:bg-incompatible/10"
      >
        <Icon name="delete" className="text-[18px]" />
        Eliminar mi cuenta
      </button>
      <ConfirmDialog
        open={open}
        title="¿Eliminar tu cuenta?"
        message={
          <>
            Se borrarán tus datos personales y no podrás recuperar la cuenta. Escribe tu contraseña
            para confirmar.
            <span className="mt-space-sm block">
              <label htmlFor="eliminar-clave" className="sr-only">
                Contraseña
              </label>
              <input
                id="eliminar-clave"
                type="password"
                autoComplete="current-password"
                placeholder="Tu contraseña"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={inputClass}
              />
            </span>
          </>
        }
        confirmLabel="Eliminar mi cuenta"
        busyLabel="Eliminando…"
        danger
        busy={busy}
        error={error}
        onConfirm={confirm}
        onClose={close}
      />
    </section>
  );
}
