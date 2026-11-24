import { create } from 'zustand';

const initial = { status: 'loading', user: null, accessToken: null };

/**
 * Sesión del usuario. El token de acceso vive SOLO en memoria (nunca en localStorage ni en
 * sessionStorage): al recargar se recupera con el refresco por cookie (POST /auth/refresh).
 * `status`: 'loading' (aún no sabemos), 'authenticated' o 'guest'.
 */
export const useSessionStore = create(() => initial);

export const getAccessToken = () => useSessionStore.getState().accessToken;

/**
 * Marca de "este navegador ya tuvo una sesión". Es solo un 1 en localStorage, sin token ni datos
 * de la persona (el token sigue viviendo solo en memoria). Sirve para no pedir la renovación de
 * sesión (POST /auth/refresh) en cada carga de página cuando nunca hubo sesión: la API limita los
 * intentos de acceso por IP y las visitas anónimas los gastaban para nada.
 */
export const SESSION_HINT_KEY = 'pcbuilder:sesion';

/** Sin acceso al almacenamiento (modo privado, bloqueado) se asume que puede haber sesión. */
export function hasSessionHint() {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return true;
  }
}

const markSession = () => {
  try {
    localStorage.setItem(SESSION_HINT_KEY, '1');
  } catch {
    // Sin almacenamiento: se seguirá intentando renovar la sesión en cada carga
  }
};

const clearSessionHint = () => {
  try {
    localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Nada que borrar
  }
};

/** @param {{ accessToken: string, user: { id: string, email: string, fullName: string, role: string } }} auth */
export const setAuthenticated = ({ accessToken, user }) => {
  markSession();
  useSessionStore.setState({ status: 'authenticated', user, accessToken });
};

/**
 * Deja la sesión como visitante. Por defecto olvida también la marca de sesión; con
 * `keepHint` la conserva (cuando no sabemos si la sesión sigue: sin red, límite de intentos o
 * error del servidor), para volver a intentarlo en la próxima carga.
 * @param {{ keepHint?: boolean }} [options]
 */
export const setGuest = ({ keepHint = false } = {}) => {
  if (!keepHint) clearSessionHint();
  useSessionStore.setState({ status: 'guest', user: null, accessToken: null });
};

/** Vuelve al estado inicial (solo para pruebas). */
export const resetSessionStore = () => {
  clearSessionHint();
  useSessionStore.setState(initial);
};
