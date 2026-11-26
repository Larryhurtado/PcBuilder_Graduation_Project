import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { errorHandler, notFoundHandler } from './http/error-handler.js';
import { requestId } from './http/request-id.js';
import { createDb } from './kernel/db.js';
import { defaultEmail, defaultStorage } from './kernel/adapters.js';
import { createEventBus } from './kernel/event-bus.js';
import { createAnalyticsModule } from './modules/analytics/index.js';
import { createBuildsModule } from './modules/builds/index.js';
import { createCatalogModule } from './modules/catalog/index.js';
import { createCompatModule } from './modules/compat/index.js';
import { createIdentityModule } from './modules/identity/index.js';
import { createNotificationsModule } from './modules/notifications/index.js';
import { createOffersModule } from './modules/offers/index.js';
import { createStoresModule } from './modules/stores/index.js';
import { createVerificationModule } from './modules/verification/index.js';

/**
 * Construye la aplicación Express sin arrancarla (así se puede probar con supertest).
 * @param {{ config: ReturnType<import('./kernel/config.js').loadConfig>, pool?: { query: Function } | null, logger?: import('pino').Logger, email?: { send: Function }, storage?: object, rateLimits?: { auth?: object, forgot?: object, login?: object, refresh?: object } }} options
 * `email` es el puerto de correo (por defecto, el adaptador de consola)
 */
export function createApp({
  config,
  pool = null,
  logger,
  email,
  storage: storageOverride,
  rateLimits = {},
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Detrás de un proxy, la IP real llega en X-Forwarded-For
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);

  app.use(requestId);
  if (logger) app.use(pinoHttp({ logger, genReqId: (req) => req.id }));
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN.split(',').map((o) => o.trim()), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Salud del proceso y de la base de datos (Diseño Integral, 3.7)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/ready', async (_req, res) => {
    if (!pool) {
      return res.status(503).json({ status: 'not_ready', reason: 'database_not_configured' });
    }
    try {
      await pool.query('SELECT 1');
      return res.json({ status: 'ready' });
    } catch {
      return res.status(503).json({ status: 'not_ready', reason: 'database_unreachable' });
    }
  });

  // Todas las rutas de negocio cuelgan de /api/v1. Cada módulo monta aquí su router.
  const api = express.Router();
  if (pool) {
    const db = createDb(pool);
    const events = createEventBus({
      onError: (event, error) =>
        logger?.error({ err: error }, `Error en un manejador de "${event}"`),
    });
    const identity = createIdentityModule({
      db,
      jwtSecret: config.JWT_SECRET,
      secureCookie: config.NODE_ENV === 'production',
      email: email ?? defaultEmail(config, logger),
      events,
      webUrl: config.WEB_URL ?? config.CORS_ORIGIN.split(',')[0].trim(),
      onEmailError: (error) => logger?.error({ err: error }, 'No se pudo enviar el correo'),
      rateLimitOptions: rateLimits.auth,
      forgotRateLimitOptions: rateLimits.forgot,
      loginRateLimitOptions: rateLimits.login,
      refreshRateLimitOptions: rateLimits.refresh,
    });
    api.use(identity.router);
    app.locals.auth = identity.middleware;
    const storage = storageOverride ?? defaultStorage(config);
    const verification = createVerificationModule({ db });
    const stores = createStoresModule({
      storage,
      supportWhatsapp: config.SUPPORT_WHATSAPP_E164 ?? null,
      db,
      identity: identity.facade,
      verification: verification.facade,
      imageUrl: (key) => (key ? storage.url(key) : null),
      auth: identity.middleware,
    });
    api.use(stores.router);
    const catalog = createCatalogModule({ db, auth: identity.middleware });
    api.use(catalog.router);
    const compat = createCompatModule({ catalog: catalog.facade });
    api.use(compat.router);
    const notifications = createNotificationsModule({ db, auth: identity.middleware });
    api.use(notifications.router);
    const offers = createOffersModule({
      notifications: notifications.facade,
      db,
      catalog: catalog.facade,
      stores: stores.facade,
      storage,
      auth: identity.middleware,
      identity: identity.facade,
    });
    api.use(offers.router);
    api.use(offers.sellerRouter);
    const builds = createBuildsModule({
      db,
      compat: compat.facade,
      offers: offers.facade,
      catalog: catalog.facade,
      auth: identity.middleware,
      events,
    });
    api.use(builds.router);
    // Fotos subidas en disco local: se sirven como archivos estáticos. Con Cloudinary las entrega su CDN.
    if (storage.root) {
      app.use('/storage', express.static(storage.root, { index: false, dotfiles: 'deny' }));
    }
    const analytics = createAnalyticsModule({
      db,
      offers: offers.facade,
      stores: stores.facade,
      auth: identity.middleware,
      secret: config.ANALYTICS_SECRET,
    });
    api.use(analytics.router);
    app.locals.analytics = analytics.facade;
  }
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
