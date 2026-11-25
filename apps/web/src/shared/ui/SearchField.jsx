import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';

/**
 * Campo de búsqueda: busca solo al dejar de escribir (o con Enter). `initial` es el valor que hoy
 * tiene la URL. Si cambia por fuera (limpiar los filtros, "atrás"), el campo lo sigue; si cambió
 * porque se buscó desde aquí, no se pisa lo que la persona sigue escribiendo, y el campo nunca se
 * vuelve a montar (así no pierde el foco a mitad de palabra).
 * @param {{ initial: string, onSearch: (value: string) => void, label: string, placeholder: string, className?: string }} props
 */
export default function SearchField({ initial, onSearch, label, placeholder, className = '' }) {
  const [value, setValue] = useState(initial);
  // Lo último que este campo mandó a buscar, y el último `initial` que ya se tuvo en cuenta
  const [sent, setSent] = useState(initial);
  const [seen, setSeen] = useState(initial);

  if (initial !== seen) {
    setSeen(initial);
    if (initial !== sent) {
      setValue(initial);
      setSent(initial);
    }
  }

  const search = (text) => {
    setSent(text);
    onSearch(text);
  };

  useEffect(() => {
    if (value.trim() === initial) return undefined;
    const timer = setTimeout(() => {
      const text = value.trim();
      setSent(text);
      onSearch(text);
    }, 350);
    return () => clearTimeout(timer);
  }, [value, initial, onSearch]);

  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        search(value.trim());
      }}
      className={`relative flex-1 ${className}`}
    >
      <Icon
        name="search"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline"
      />
      <input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        className="h-12 w-full rounded-xl border border-outline-variant bg-surface pl-11 pr-3 text-body-sm text-on-surface focus:border-primary-container focus:outline-none focus:ring-3 focus:ring-primary-container/25"
      />
    </form>
  );
}
