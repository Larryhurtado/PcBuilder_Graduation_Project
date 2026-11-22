import { useSession } from '../../shared/session/useSession.js';
import ErrorNotice from '../../shared/ui/ErrorNotice.jsx';
import { card, number } from './kpi.jsx';
import { useByHour } from './queries.js';

/** "0" → "12 a. m.", "13" → "1 p. m." */
const hourLabel = (hour) => {
  const suffix = hour < 12 ? 'a. m.' : 'p. m.';
  return `${hour % 12 === 0 ? 12 : hour % 12} ${suffix}`;
};

/**
 * Cuándo ven y escriben los compradores: visitas y clics a WhatsApp por hora del día (hora de
 * Colombia) en el rango elegido, con las 3 horas de más clics destacadas.
 * @param {{ range: { from: string, to: string } }} props
 */
export default function HourlyActivity({ range }) {
  const { user } = useSession();
  const hours = useByHour(user?.id, range);
  const data = hours.data ?? [];
  const peak = Math.max(1, ...data.map((item) => item.views));
  const busiest = [...data]
    .filter((item) => item.whatsappClicks > 0)
    .sort((a, b) => b.whatsappClicks - a.whatsappClicks || a.hour - b.hour)
    .slice(0, 3);

  return (
    <section aria-labelledby="horas-titulo" className={`${card} space-y-space-md`}>
      <div>
        <h2 id="horas-titulo" className="text-headline-sm text-on-surface">
          Actividad por hora
        </h2>
        <p className="text-body-sm text-on-surface-variant">
          A qué horas te visitan y te escriben, en hora de Colombia.
        </p>
      </div>

      {hours.isError ? (
        <ErrorNotice message="No pudimos cargar la actividad por hora." onRetry={hours.refetch} />
      ) : hours.isPending ? (
        <div
          role="status"
          aria-label="Cargando la actividad por hora"
          className="h-40 rounded-xl bg-surface motion-safe:animate-pulse"
        />
      ) : data.every((item) => item.views === 0 && item.whatsappClicks === 0) ? (
        <p className="rounded-xl bg-surface p-space-md text-body-sm text-on-surface-variant">
          Todavía no hay actividad en estas fechas.
        </p>
      ) : (
        <>
          {busiest.length > 0 && (
            <p className="text-body-md text-on-surface">
              Más clics a WhatsApp:{' '}
              {busiest.map((item, index) => (
                <span key={item.hour}>
                  {index > 0 && ', '}
                  <strong className="font-semibold">{hourLabel(item.hour)}</strong>{' '}
                  <span className="tnum text-on-surface-variant">
                    ({number.format(item.whatsappClicks)})
                  </span>
                </span>
              ))}
              .
            </p>
          )}
          <ol aria-label="Visitas por hora" className="flex h-32 items-end gap-0.5">
            {data.map((item) => (
              <li
                key={item.hour}
                className="flex h-full min-w-0 flex-1 flex-col justify-end"
                title={`${hourLabel(item.hour)}: ${number.format(item.views)} visitas, ${number.format(item.whatsappClicks)} clics`}
              >
                <span className="sr-only">
                  {hourLabel(item.hour)}: {number.format(item.views)} visitas y{' '}
                  {number.format(item.whatsappClicks)} clics
                </span>
                <span
                  aria-hidden="true"
                  className="block w-full rounded-t bg-primary/70"
                  style={{ height: `${Math.max(2, (item.views / peak) * 100)}%` }}
                />
              </li>
            ))}
          </ol>
          <div aria-hidden="true" className="tnum flex justify-between text-[11px] text-outline">
            <span>12 a. m.</span>
            <span>6 a. m.</span>
            <span>12 p. m.</span>
            <span>6 p. m.</span>
            <span>11 p. m.</span>
          </div>
        </>
      )}
    </section>
  );
}
