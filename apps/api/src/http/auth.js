import { AppError } from '../kernel/errors.js';

/**
 * Middlewares de autenticación y autorización por rol. `authenticate` es la función de la fachada
 * de identity: recibe el token de acceso y devuelve `{ userId, role }` o lanza un AppError.
 * @param {(token: string) => { userId: string, role: string }} authenticate
 * @param {(userId: string) => Promise<void>} [checkAccount] comprueba en la base que la cuenta siga
 *   activa y lanza si no: así un token todavía vigente deja de servir al eliminar la cuenta
 */
export function createAuthMiddleware(authenticate, checkAccount) {
  /** Exige `Authorization: Bearer <token>` y deja el usuario en `req.user`. */
  function requireAuth(req, _res, next) {
    const match = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '');
    if (!match) return next(new AppError('UNAUTHENTICATED'));
    try {
      req.user = authenticate(match[1]);
    } catch (error) {
      return next(error);
    }
    if (!checkAccount) return next();
    return checkAccount(req.user.userId).then(() => next(), next);
  }

  /**
   * Sesión opcional: sin encabezado `Authorization` sigue como visitante (`req.user` indefinido);
   * con uno, debe ser válido (un token vencido responde TOKEN_EXPIRED para que el cliente refresque).
   */
  function optionalAuth(req, res, next) {
    if (!req.get('authorization')) return next();
    return requireAuth(req, res, next);
  }

  /**
   * Sesión que mejora la respuesta pero no la condiciona (por ejemplo el orden del catálogo): con
   * un token válido deja `req.user`; sin token, con un token vencido o inválido sigue como
   * visitante y nunca responde 401.
   */
  function softAuth(req, _res, next) {
    const match = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '');
    if (match) {
      try {
        req.user = authenticate(match[1]);
      } catch {
        // token vencido o inválido: se trata como visitante
      }
    }
    next();
  }

  /** Exige uno de los roles indicados (se usa después de requireAuth). */
  const requireRole =
    (...roles) =>
    (req, _res, next) =>
      roles.includes(req.user?.role) ? next() : next(new AppError('ROLE_FORBIDDEN'));

  return { requireAuth, optionalAuth, softAuth, requireRole };
}
