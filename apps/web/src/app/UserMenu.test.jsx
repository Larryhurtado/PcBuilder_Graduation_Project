import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../mocks/auth.js';
import { renderApp } from '../test/utils.jsx';

const [buyer, seller] = demoUsers;
const location = (router) => router.state.location.pathname + router.state.location.search;
const trigger = () => screen.findByRole('button', { name: 'Mi cuenta' });
const menu = () => within(screen.getByRole('navigation', { name: 'Mi cuenta' }));

const open = async (account = buyer, path = '/tiendas') => {
  signInMock(account);
  const utils = renderApp(path);
  const button = await trigger();
  const user = userEvent.setup();
  await user.click(button);
  return { ...utils, user, button };
};

describe('Menú de la persona con sesión', () => {
  it('cerrado por defecto, sin botón suelto de cerrar sesión en la barra', async () => {
    signInMock(buyer);
    renderApp('/tiendas');
    const button = await trigger();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Mi cuenta' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('banner')).queryByRole('button', { name: 'Cerrar sesión' }),
    ).not.toBeInTheDocument();
  });

  it('al abrirlo muestra el nombre, el correo y las opciones del comprador', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Mi cuenta' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText(buyer.fullName, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(buyer.email)).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/cuenta');
    expect(menu().getByRole('link', { name: 'Mis armados' })).toHaveAttribute(
      'href',
      '/cuenta/armados',
    );
    expect(menu().getByRole('link', { name: 'Favoritos' })).toHaveAttribute(
      'href',
      '/cuenta/favoritos',
    );
    expect(menu().getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(menu().queryByRole('link', { name: 'Panel de vendedor' })).not.toBeInTheDocument();
  });

  it('un vendedor tiene además el acceso a su panel', async () => {
    await open(seller);
    expect(menu().getByRole('link', { name: 'Panel de vendedor' })).toHaveAttribute(
      'href',
      '/vendedor',
    );
  });

  it('elegir una opción lleva a esa página y cierra el menú', async () => {
    const { user, router } = await open();
    await user.click(menu().getByRole('link', { name: 'Favoritos' }));
    await waitFor(() => expect(location(router)).toBe('/cuenta/favoritos'));
    expect(screen.queryByRole('navigation', { name: 'Mi cuenta' })).not.toBeInTheDocument();
  });

  it('el panel de vendedor lleva al dashboard', async () => {
    const { user, router } = await open(seller);
    await user.click(menu().getByRole('link', { name: 'Panel de vendedor' }));
    await waitFor(() => expect(location(router)).toBe('/vendedor'));
  });

  it('Escape lo cierra y devuelve el foco al círculo de perfil', async () => {
    const { user, button } = await open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Mi cuenta' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('un clic fuera lo cierra', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('main'));
    expect(screen.queryByRole('navigation', { name: 'Mi cuenta' })).not.toBeInTheDocument();
  });

  it('volver a tocar el círculo también lo cierra', async () => {
    const { user, button } = await open();
    await user.click(button);
    expect(screen.queryByRole('navigation', { name: 'Mi cuenta' })).not.toBeInTheDocument();
  });

  it('"Cerrar sesión" cierra la sesión y la barra vuelve a ofrecer Ingresar', async () => {
    const { user } = await open();
    await user.click(menu().getByRole('button', { name: 'Cerrar sesión' }));
    expect(
      await within(screen.getByRole('banner')).findByRole('link', { name: 'Ingresar' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mi cuenta' })).not.toBeInTheDocument();
  });

  it('un visitante no ve el menú, solo Ingresar', () => {
    renderApp('/tiendas');
    expect(screen.queryByRole('button', { name: 'Mi cuenta' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('banner')).getByRole('link', { name: 'Ingresar' }),
    ).toBeInTheDocument();
  });
});

describe('Menú de la persona: zona táctil (H-016)', () => {
  it('el botón mide 44 px aunque el círculo se vea de 32', async () => {
    signInMock(buyer);
    renderApp('/tiendas');
    const button = await trigger();
    expect(button).toHaveClass('h-11', 'w-11');
    expect(button.firstElementChild).toHaveClass('h-8', 'w-8');
  });
});
