import Icon from '../../shared/ui/Icon.jsx';
import { badBorder, inputClass, invalid, okBorder } from './PublishFields.jsx';
import { WEEKDAYS } from './settings.js';

const timeClass = (error) => `${inputClass} w-32 ${error ? badBorder : okBorder}`;

/**
 * Editor del horario de atención: por cada día, abierto o cerrado y las horas de apertura y cierre,
 * más una nota libre (festivos, almuerzo…). Es un campo controlado del formulario de Ajustes.
 * @param {{ hours: ReturnType<typeof import('./settings.js').hoursDraft>, errors: Record<string, string>, onChange: (hours: any) => void }} props
 */
export default function HoursEditor({ hours, errors, onChange }) {
  const setDay = (key, next) =>
    onChange({ ...hours, days: { ...hours.days, [key]: { ...hours.days[key], ...next } } });

  const copyMonday = () => {
    const monday = hours.days.monday;
    const days = Object.fromEntries(WEEKDAYS.map(({ key }) => [key, { ...monday }]));
    onChange({ ...hours, days });
  };

  return (
    <fieldset className="space-y-space-sm rounded-2xl bg-surface p-space-md">
      <legend className="sr-only">Horario de atención</legend>
      <div className="flex flex-wrap items-start justify-between gap-space-sm">
        <div className="space-y-0.5">
          <p className="text-label-md text-on-surface">Horario de atención</p>
          <p className="text-body-sm text-on-surface-variant">
            Los compradores lo ven en el perfil de tu tienda.
          </p>
        </div>
        <button
          type="button"
          onClick={copyMonday}
          className="min-h-11 rounded-xl px-3 text-label-md text-primary transition-colors hover:bg-surface-variant"
        >
          Copiar el del lunes a toda la semana
        </button>
      </div>

      <ul className="space-y-space-xs">
        {WEEKDAYS.map(({ key, label }) => {
          const day = hours.days[key];
          const error = errors[`hours.${key}`];
          return (
            <li key={key} className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-space-md gap-y-space-xs">
                <label className="flex min-h-11 w-36 shrink-0 items-center gap-2 text-label-md text-on-surface">
                  <input
                    type="checkbox"
                    checked={day.open}
                    onChange={(event) => setDay(key, { open: event.target.checked })}
                    aria-label={`${label}: abierto`}
                    className="h-5 w-5 accent-primary"
                  />
                  {label}
                </label>
                {day.open ? (
                  <div className="flex flex-wrap items-center gap-space-xs">
                    <input
                      type="time"
                      value={day.from}
                      onChange={(event) => setDay(key, { from: event.target.value })}
                      aria-label={`${label}: hora de apertura`}
                      className={timeClass(error)}
                      {...invalid(`hours-${key}`, error)}
                    />
                    <span aria-hidden="true" className="text-outline">
                      a
                    </span>
                    <input
                      type="time"
                      value={day.to}
                      onChange={(event) => setDay(key, { to: event.target.value })}
                      aria-label={`${label}: hora de cierre`}
                      className={timeClass(error)}
                      {...invalid(`hours-${key}`, error)}
                    />
                  </div>
                ) : (
                  <span className="text-body-md text-outline">Cerrado</span>
                )}
              </div>
              {error && (
                <p
                  id={`hours-${key}-error`}
                  className="flex items-start gap-1 text-body-sm text-incompatible"
                >
                  <Icon name="error" className="mt-0.5 text-[16px]" />
                  <span>{error}</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="space-y-1.5">
        <label htmlFor="aj-horario-notas" className="text-label-md text-on-surface">
          Nota del horario <span className="text-outline">(opcional)</span>
        </label>
        <input
          id="aj-horario-notas"
          value={hours.notes}
          onChange={(event) => onChange({ ...hours, notes: event.target.value })}
          placeholder="Festivos cerrado. Almuerzo de 12:00 a 13:00."
          className={`${inputClass} ${errors.hoursNotes ? badBorder : okBorder}`}
          {...invalid('aj-horario-notas', errors.hoursNotes)}
        />
        {errors.hoursNotes ? (
          <p id="aj-horario-notas-error" className="text-body-sm text-incompatible">
            {errors.hoursNotes}
          </p>
        ) : (
          <p className="text-body-sm text-outline">{hours.notes.length} de 200 caracteres</p>
        )}
      </div>
    </fieldset>
  );
}
