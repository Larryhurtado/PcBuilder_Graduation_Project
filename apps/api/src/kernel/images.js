/** Reglas comunes de las imágenes que suben los vendedores (fotos de ofertas y logo). */
export const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png' };

const MAGIC = {
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};

/** Nombre que genera la API en el paso 1 de la subida: UUID y extensión. */
export const UPLOAD_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

/**
 * Comprueba que el archivo recibido es de verdad una imagen JPG o PNG: el nombre es el generado,
 * la extensión coincide con el tipo declarado y los primeros bytes son los de ese formato.
 * @param {{ name: string, mimeType?: string, bytes: unknown }} file
 */
export function isValidImage({ name, mimeType, bytes }) {
  const magic = MAGIC[mimeType];
  return Boolean(
    UPLOAD_NAME.test(name) &&
    name.endsWith(`.${EXTENSIONS[mimeType]}`) &&
    Buffer.isBuffer(bytes) &&
    bytes.length > 0 &&
    magic &&
    bytes.subarray(0, magic.length).equals(magic),
  );
}
