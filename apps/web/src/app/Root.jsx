import { useEffect } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { bootstrapSession } from '../shared/session/actions.js';

/**
 * Raíz de todas las rutas: al cargar la app intenta restaurar la sesión con la cookie de refresco.
 * Va por encima de los dos marcos (el público y el del portal del vendedor) y de las guardas de
 * ruta, que esperan a que esto termine.
 *
 * También controla el desplazamiento: una página nueva empieza arriba (antes quedaba a la altura
 * donde estaba la anterior) y "atrás"/"adelante" devuelven a donde se estaba. La clave es la ruta,
 * no la URL completa, así que cambiar un filtro del catálogo (que solo cambia la búsqueda de la
 * URL) no salta al inicio de la página.
 */
export default function Root() {
  useEffect(() => {
    bootstrapSession();
  }, []);

  return (
    <>
      <Outlet />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </>
  );
}
