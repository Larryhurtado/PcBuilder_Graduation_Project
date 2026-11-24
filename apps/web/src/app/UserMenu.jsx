import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { logout } from '../shared/session/actions.js';
import Icon from '../shared/ui/Icon.jsx';

const itemClass =
  'flex h-11 w-full items-center gap-space-sm rounded-xl px-space-sm text-left text-label-md text-on-surface-variant transition-colors hover:bg-surface-variant hover:text-on-surface motion-reduce:transition-none';

/**
 * Menú de la persona con sesión: el círculo de perfil abre sus accesos (perfil, armados,
 * favoritos y, si vende, el panel de vendedor) y la salida. Se cierra con Escape, al hacer clic
 * fuera y al elegir una opción.
 * @param {{ user: { fullName: string, email: string, role: string } }} props
 */
export default function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const links = [
    ...(user.role === 'seller'
      ? [{ to: '/vendedor', icon: 'storefront', label: 'Panel de vendedor' }]
      : []),
    { to: '/cuenta', icon: 'person', label: 'Mi perfil' },
    { to: '/cuenta/armados', icon: 'computer', label: 'Mis armados' },
    { to: '/cuenta/favoritos', icon: 'favorite', label: 'Favoritos' },
  ];

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="menu-usuario"
        aria-label="Mi cuenta"
        title={user.fullName}
        className="group flex h-11 w-11 items-center justify-center rounded-full outline-offset-0 motion-reduce:transition-none"
      >
        {/* El círculo se ve de 32 px; la zona táctil del botón es de 44 px */}
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-on-primary transition-shadow group-hover:ring-2 group-hover:ring-primary/40 group-aria-expanded:ring-2 group-aria-expanded:ring-primary/60 motion-reduce:transition-none">
          <Icon name="person" className="text-[18px]" />
        </span>
      </button>

      {open && (
        <div
          id="menu-usuario"
          className="absolute right-0 top-full z-50 mt-3 w-64 rounded-2xl border border-outline-variant bg-surface-container-high p-space-xs shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <div className="min-w-0 border-b border-outline-variant/60 px-space-sm pb-space-xs pt-1">
            <p className="truncate text-label-md text-on-surface">{user.fullName}</p>
            <p className="truncate text-body-sm text-on-surface-variant">{user.email}</p>
          </div>
          <nav aria-label="Mi cuenta" className="flex flex-col gap-0.5 pt-space-xs">
            {links.map(({ to, icon, label }) => (
              <Link key={to} to={to} onClick={close} className={itemClass}>
                <Icon name={icon} className="text-[20px]" />
                {label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                close();
                logout();
              }}
              className={`${itemClass} mt-0.5 border-t border-outline-variant/60 pt-0.5`}
            >
              <Icon name="logout" className="text-[20px]" />
              Cerrar sesión
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
