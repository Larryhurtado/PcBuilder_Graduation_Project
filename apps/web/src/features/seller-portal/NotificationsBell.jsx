import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../shared/session/useSession.js';
import Icon from '../../shared/ui/Icon.jsx';
import { badgeText, describeNotification, timeAgo } from './notifications.js';
import { useNotificationActions, useNotifications } from './queries.js';

const PANEL_ID = 'panel-notificaciones';

/** Una notificación: sin leer lleva un punto y el título en negrita; al tocarla se marca leída. */
function Item({ notification, onOpen }) {
  const view = describeNotification(notification);
  const content = (
    <>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface ${view.tone}`}
      >
        <Icon name={view.icon} className="text-[20px]" />
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span
          className={`block text-label-md ${notification.read ? 'text-on-surface-variant' : 'text-on-surface'}`}
        >
          {notification.title}
          {!notification.read && <span className="sr-only"> (sin leer)</span>}
        </span>
        {notification.body && (
          <span className="block text-body-sm text-on-surface-variant">{notification.body}</span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-outline">
          <span>{timeAgo(notification.createdAt)}</span>
          {view.to && view.cta && <span className="text-primary">{view.cta}</span>}
        </span>
      </span>
      {!notification.read && (
        <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
      )}
    </>
  );
  const className =
    'flex w-full items-start gap-space-sm rounded-xl p-space-sm text-left transition-colors hover:bg-surface-variant motion-reduce:transition-none';

  return view.to ? (
    <Link to={view.to} onClick={() => onOpen(notification)} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={() => onOpen(notification)} className={className}>
      {content}
    </button>
  );
}

/**
 * Campana del encabezado del portal: cuántas notificaciones sin leer hay y, al abrirla, la lista
 * (agotadas, poco stock, tienda aprobada). Se renueva sola cada minuto. Se cierra con Escape, al
 * hacer clic fuera y al elegir una notificación.
 */
export default function NotificationsBell() {
  const { user } = useSession();
  const query = useNotifications(user?.id);
  const { markRead, markAll } = useNotificationActions(user?.id);
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unread = query.data?.unreadCount ?? 0;
  const items = query.data?.items ?? [];

  const handleOpen = (notification) => {
    if (!notification.read) markRead.mutate(notification.id);
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
        className="relative flex h-11 w-11 items-center justify-center rounded-xl text-outline outline-offset-2 transition-colors hover:bg-surface-variant hover:text-on-surface aria-expanded:bg-surface-variant aria-expanded:text-on-surface motion-reduce:transition-none"
      >
        <Icon name="notifications" className="text-[20px]" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="tnum absolute right-1 top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-incompatible px-1 text-[10px] font-bold leading-none text-white"
          >
            {badgeText(unread)}
          </span>
        )}
      </button>

      {open && (
        <section
          id={PANEL_ID}
          aria-label="Notificaciones"
          className="absolute right-0 top-full z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-outline-variant bg-surface-container-high p-space-xs shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between gap-space-sm px-space-sm pb-space-xs pt-1">
            <h2 className="text-label-md text-on-surface">Notificaciones</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="min-h-11 rounded-lg px-2 text-label-md text-primary transition-colors hover:bg-surface-variant disabled:opacity-60"
              >
                Marcar todas como leídas
              </button>
            )}
          </div>

          <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {query.isError && !query.data ? (
              <div className="space-y-space-xs p-space-sm">
                <p role="alert" className="text-body-sm text-on-surface-variant">
                  No pudimos cargar tus notificaciones.
                </p>
                <button
                  type="button"
                  onClick={() => query.refetch()}
                  className="min-h-11 rounded-lg px-2 text-label-md text-primary hover:bg-surface-variant"
                >
                  Reintentar
                </button>
              </div>
            ) : query.isPending ? (
              <p role="status" className="p-space-sm text-body-sm text-on-surface-variant">
                Cargando…
              </p>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-space-xs px-space-sm py-space-lg text-center">
                <Icon name="notifications_off" className="text-[28px] text-outline" />
                <p className="text-label-md text-on-surface">Estás al día</p>
                <p className="text-body-sm text-on-surface-variant">
                  Aquí verás cuando una oferta se agote, le queden pocas unidades o tu tienda sea
                  aprobada.
                </p>
              </div>
            ) : (
              <ul className="space-y-0.5">
                {items.map((notification) => (
                  <li key={notification.id}>
                    <Item notification={notification} onOpen={handleOpen} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
