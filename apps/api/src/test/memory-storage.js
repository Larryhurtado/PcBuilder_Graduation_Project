/** Almacenamiento en memoria para las pruebas: misma interfaz que el de disco. */
export function createMemoryStorage() {
  const files = new Map();
  return {
    files,
    url: (key) => `/storage/${key}`,
    async put(key, buffer) {
      files.set(key, buffer);
    },
    async exists(key) {
      return files.has(key);
    },
    async read(key) {
      return files.get(key);
    },
    async remove(key) {
      files.delete(key);
    },
  };
}
