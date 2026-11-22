import { createHash } from 'node:crypto';
import { isValidStorageKey } from './storage.js';

const MIME_BY_EXTENSION = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

/** Una clave `offers/tienda/foto.png` es la ruta pública `offers/tienda/foto` más su formato. */
function splitKey(key) {
  if (!isValidStorageKey(key)) throw new Error(`Clave de almacenamiento no válida: ${key}`);
  const dot = key.lastIndexOf('.');
  if (dot === -1) return { publicId: key, extension: null };
  return { publicId: key.slice(0, dot), extension: key.slice(dot + 1) };
}

/**
 * Firma de una petición a la API de Cloudinary: SHA-1 de los parámetros ordenados por nombre
 * (`a=1&b=2`) seguidos del API secret. Los parámetros `file`, `api_key`, `cloud_name` y
 * `resource_type` no se firman.
 * @param {Record<string, string | number | boolean>} params
 * @param {string} apiSecret
 */
export function signParams(params, apiSecret) {
  const toSign = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
  return createHash('sha1')
    .update(toSign + apiSecret)
    .digest('hex');
}

/**
 * Almacenamiento de fotos en Cloudinary (mismo puerto que el de disco: put, exists, read,
 * remove y url). Sin librerías: usa su API HTTP con una firma por petición.
 * @param {{ cloudName: string, apiKey: string, apiSecret: string,
 *   fetchImpl?: typeof fetch, now?: () => number }} options
 */
export function createCloudinaryStorage({
  cloudName,
  apiKey,
  apiSecret,
  fetchImpl = fetch,
  now = () => Date.now(),
}) {
  const api = `https://api.cloudinary.com/v1_1/${cloudName}/image`;
  const delivery = `https://res.cloudinary.com/${cloudName}/image/upload`;
  const timestamp = () => Math.floor(now() / 1000);

  async function call(url, form) {
    const response = await fetchImpl(url, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        `Cloudinary respondió ${response.status}: ${body?.error?.message ?? 'sin detalle'}`,
      );
    }
    return body;
  }

  /** Formulario firmado con los parámetros indicados. */
  function signedForm(params) {
    const form = new FormData();
    for (const [name, value] of Object.entries(params)) form.set(name, String(value));
    form.set('api_key', apiKey);
    form.set('signature', signParams(params, apiSecret));
    return form;
  }

  return {
    /** Sin carpeta local: la API no sirve estas fotos, Cloudinary las entrega por su CDN. */
    root: undefined,

    /** Dirección pública (CDN) con formato y calidad automáticos. */
    url: (key) => `${delivery}/f_auto,q_auto/${key}`,

    async put(key, buffer) {
      const { publicId, extension } = splitKey(key);
      const params = { overwrite: 'true', public_id: publicId, timestamp: timestamp() };
      const form = signedForm(params);
      const type = MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
      form.set('file', new Blob([buffer], { type }), key.split('/').pop());
      await call(`${api}/upload`, form);
    },

    /** La foto es pública: existe si su dirección responde 200. */
    async exists(key) {
      splitKey(key);
      try {
        const response = await fetchImpl(`${delivery}/${key}`, {
          method: 'HEAD',
          signal: AbortSignal.timeout(10_000),
        });
        return response.ok;
      } catch {
        return false;
      }
    },

    async read(key) {
      splitKey(key);
      const response = await fetchImpl(`${delivery}/${key}`, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`Cloudinary respondió ${response.status} al leer ${key}`);
      return Buffer.from(await response.arrayBuffer());
    },

    async remove(key) {
      const { publicId } = splitKey(key);
      await call(`${api}/destroy`, signedForm({ public_id: publicId, timestamp: timestamp() }));
    },
  };
}
