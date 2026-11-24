import { authResponseSchema, convertResponseSchema, meResponseSchema } from '@hw/contracts';
import { apiFetch } from '../api/client.js';
import { refreshSession } from './refresh.js';
import {
  getAccessToken,
  hasSessionHint,
  resetSessionStore,
  setAuthenticated,
  setGuest,
} from './store.js';

let bootstrapPromise = null;

/**
 * Al cargar la app: intenta restaurar la sesión con la cookie de refresco (una sola vez). Si este
 * navegador nunca tuvo una sesión no llama a la API: queda como visitante sin gastar uno de los
 * intentos de acceso que la API permite por IP.
 */
export function bootstrapSession() {
  if (!bootstrapPromise) {
    if (hasSessionHint()) {
      bootstrapPromise = refreshSession();
    } else {
      setGuest();
      bootstrapPromise = Promise.resolve(false);
    }
  }
  return bootstrapPromise;
}

/**
 * Inicia sesión (POST /auth/login) y guarda el token en memoria. Lanza ApiError si falla
 * (INVALID_CREDENTIALS, ROLE_FORBIDDEN, RATE_LIMITED o NETWORK_ERROR).
 * @param {{ email: string, password: string }} credentials
 */
export async function login(credentials) {
  const data = authResponseSchema.parse(
    await apiFetch('/auth/login', { method: 'POST', body: credentials }),
  );
  bootstrapPromise = Promise.resolve(true);
  setAuthenticated(data);
  return data.user;
}

/**
 * Crea la cuenta (POST /auth/register). El servidor abre la sesión al registrar, así que el
 * usuario queda ingresado. Lanza ApiError si falla (EMAIL_TAKEN, VALIDATION_ERROR, RATE_LIMITED o
 * NETWORK_ERROR).
 * @param {{ email: string, password: string, fullName: string, acceptTerms: true }} data
 */
export async function register(data) {
  const auth = authResponseSchema.parse(
    await apiFetch('/auth/register', { method: 'POST', body: data }),
  );
  bootstrapPromise = Promise.resolve(true);
  setAuthenticated(auth);
  return auth.user;
}

/**
 * Convierte la cuenta de comprador en vendedor (POST /seller/convert). El servidor responde con un
 * token nuevo, con rol de vendedor, que reemplaza al de memoria. Lanza ApiError si falla
 * (ROLE_FORBIDDEN si ya es vendedora, VALIDATION_ERROR, UNAUTHENTICATED…).
 * @param {{ legalName: string, tradeName: string }} data
 * @returns {Promise<{ user: object, store: object }>}
 */
export async function convertToSeller(data) {
  const { store, ...auth } = convertResponseSchema.parse(
    await apiFetch('/seller/convert', { method: 'POST', body: data }),
  );
  setAuthenticated(auth);
  return { user: auth.user, store };
}

/**
 * Cambia el nombre de la cuenta (PATCH /me) y actualiza el usuario de la sesión en memoria.
 * @param {{ fullName: string }} data
 */
export async function updateProfile(data) {
  const { user } = meResponseSchema.parse(await apiFetch('/me', { method: 'PATCH', body: data }));
  setAuthenticated({ accessToken: getAccessToken(), user });
  return user;
}

/**
 * Cambia la contraseña (POST /me/password). Un 401 INVALID_CREDENTIALS significa que la actual no
 * coincide: no es una sesión vencida y no renueva el token.
 * @param {{ currentPassword: string, newPassword: string }} data
 */
export async function changePassword(data) {
  await apiFetch('/me/password', { method: 'POST', body: data });
}

/**
 * Elimina la cuenta (DELETE /me, pide la contraseña como confirmación) y cierra la sesión local.
 * Solo las cuentas de comprador: a las de vendedor la API responde 403 ROLE_FORBIDDEN.
 * @param {{ password: string }} data
 */
export async function deleteAccount(data) {
  await apiFetch('/me', { method: 'DELETE', body: data });
  bootstrapPromise = Promise.resolve(false);
  setGuest();
}

/** Cierra la sesión: pide al servidor borrar la cookie y olvida el token. Nunca falla hacia afuera. */
export async function logout() {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch {
    // Aunque el servidor no responda, la sesión local se cierra
  } finally {
    bootstrapPromise = Promise.resolve(false);
    setGuest();
  }
}

/** Vuelve al estado inicial (solo para pruebas). */
export function resetSession() {
  bootstrapPromise = null;
  resetSessionStore();
}
