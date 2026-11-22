// Fachada pública del módulo `notifications` (regla M-1): lo único que otros módulos pueden importar.
// Operación: notify(userId, { kind, title, body?, data? }), que deja un aviso en la bandeja del
// usuario (la campana del portal del vendedor). El envío por correo llegará con el proveedor de correo.
import { createNotificationsRepository } from './repository.js';
import { createNotificationsRouter } from './routes.js';
import { createNotificationsService } from './service.js';

/** @param {{ db: { query: Function }, auth: { requireAuth: Function, requireRole: Function } }} deps */
export function createNotificationsModule({ db, auth }) {
  const service = createNotificationsService({ repository: createNotificationsRepository(db) });
  return {
    router: createNotificationsRouter({ service, auth }),
    facade: { notify: service.notify },
  };
}
