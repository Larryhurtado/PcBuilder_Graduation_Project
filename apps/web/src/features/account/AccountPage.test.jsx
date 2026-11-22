import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { preferredCities } from '@hw/contracts';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';

const [buyer, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;
/** Guarda el cuerpo de cada PATCH /me y deja que el mock responda como siempre. */
const capturePatch = () => {
  const calls = [];
  server.use(
    http.patch(route('/me'), async ({ request }) => {
      calls.push(await request.clone().json());
      return undefined;
    }),
  );
  return calls;
};
const location = (router) => router.state.location.pathname + router.state.location.search;

const open = async (user = buyer) => {
  signInMock(user);
  const utils = renderApp('/cuenta');
  await screen.findByRole('heading', { level: 1, name: 'Mi cuenta' });
  return utils;
};
const menu = () => within(screen.getByRole('navigation', { name: 'Menú de la cuenta' }));
const error500 = () =>
  HttpResponse.json(
    { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
    { status: 500 },
  );

describe('Mi cuenta: datos de la persona', () => {
  it('muestra el nombre, el correo y el tipo de cuenta reales', async () => {
    await open();
    const card = within(screen.getByRole('complementary', { name: 'Perfil' }));
    expect(card.getByText(buyer.fullName)).toBeInTheDocument();
    expect(card.getByText(buyer.email)).toBeInTheDocument();
    expect(card.getByText('Cuenta de comprador')).toBeInTheDocument();
    expect(card.getByText('CC')).toBeInTheDocument(); // iniciales
    expect(document.title).toBe('Mi cuenta · PcBuilder');
  });

  it('un vendedor ve su tipo de cuenta', async () => {
    await open(seller);
    expect(screen.getByText('Cuenta de vendedor')).toBeInTheDocument();
  });

  it('el breadcrumb vuelve al inicio', async () => {
    await open();
    const nav = within(screen.getByRole('navigation', { name: 'Ruta de navegación' }));
    expect(nav.getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/');
  });

  it('los datos del perfil muestran los valores reales, con el correo de solo lectura', async () => {
    await open();
    expect(screen.getByLabelText('Nombre y apellido')).toHaveValue(buyer.fullName);
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue(buyer.email);
    expect(screen.getByText('Solo lectura')).toBeInTheDocument();
  });

  it('no inventa datos que la API no entrega', async () => {
    await open();
    expect(document.body).not.toHaveTextContent(
      /RFC 5322|Argon2|Sede principal|Nodo Bogot|Hubs Regionales|entropía|supresión criptográfica|Decreto 1377/i,
    );
  });
});

describe('Mi cuenta: menú', () => {
  it('lista los contadores de armados y favoritos que devuelve la API', async () => {
    await open();
    const builds = menu().getByRole('link', { name: /Mis armados/ });
    const wishlist = menu().getByRole('link', { name: /Favoritos/ });
    await waitFor(() => expect(builds).toHaveTextContent('3'));
    await waitFor(() => expect(wishlist).toHaveTextContent('3'));
    expect(builds).toHaveAttribute('href', '/cuenta/armados');
    expect(wishlist).toHaveAttribute('href', '/cuenta/favoritos');
  });

  it('una cuenta sin armados ni favoritos muestra cero', async () => {
    await open(seller);
    const builds = menu().getByRole('link', { name: /Mis armados/ });
    await waitFor(() => expect(builds).toHaveTextContent('0'));
  });

  it('si fallan los contadores el menú sigue funcionando sin mostrar números', async () => {
    server.use(http.get(route('/me/builds'), error500), http.get(route('/me/wishlist'), error500));
    await open();
    const builds = menu().getByRole('link', { name: /Mis armados/ });
    await waitFor(() => expect(builds).not.toHaveTextContent('…'));
    expect(builds).toHaveAccessibleName('Mis armados');
    expect(builds).toHaveAttribute('href', '/cuenta/armados');
  });

  it('marca la página actual', async () => {
    await open();
    expect(menu().getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('aria-current', 'page');
  });

  it('un comprador ve "Ser vendedor" y un vendedor no', async () => {
    await open(buyer);
    expect(menu().getByRole('link', { name: 'Ser vendedor' })).toHaveAttribute('href', '/vender');
  });

  it('un vendedor no ve "Ser vendedor"', async () => {
    await open(seller);
    expect(menu().queryByRole('link', { name: 'Ser vendedor' })).not.toBeInTheDocument();
  });

  it('"Cerrar sesión" cierra la sesión y lleva a ingresar', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(menu().getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { level: 1, name: 'Ingresar a tu cuenta' });
    expect(location(router)).toBe('/ingresar?next=%2Fcuenta');
  });
});

describe('Mi cuenta: editar el nombre', () => {
  it('guarda el nuevo nombre y lo muestra en el perfil', async () => {
    const user = userEvent.setup();
    await open();
    const save = screen.getByRole('button', { name: /Guardar cambios/ });
    expect(save).toBeDisabled(); // sin cambios no hay nada que guardar
    const input = screen.getByLabelText('Nombre y apellido');
    await user.clear(input);
    await user.type(input, 'Camila Pérez');
    await user.click(save);
    expect(await screen.findByText('Guardamos tus datos.')).toBeInTheDocument();
    const card = within(screen.getByRole('complementary', { name: 'Perfil' }));
    expect(card.getByText('Camila Pérez')).toBeInTheDocument();
  });

  it('un nombre demasiado corto no se envía', async () => {
    const user = userEvent.setup();
    await open();
    const input = screen.getByLabelText('Nombre y apellido');
    await user.clear(input);
    await user.type(input, 'C');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    expect(await screen.findByText(/entre 2 y 120 caracteres/)).toBeInTheDocument();
  });

  it('si el servidor falla muestra el error y deja editar de nuevo', async () => {
    server.use(http.patch(route('/me'), error500));
    const user = userEvent.setup();
    await open();
    await user.type(screen.getByLabelText('Nombre y apellido'), ' Z');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar cambios/ })).toBeEnabled();
  });

  it('el correo es de solo lectura y las alertas siguen como próximamente', async () => {
    await open();
    expect(screen.getByLabelText('Correo electrónico')).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Alertas de precio' })).toBeDisabled();
    expect(screen.getAllByText('Próximamente').length).toBeGreaterThanOrEqual(1);
  });

  it('la ciudad preferida ofrece las ciudades del contrato y ya no está deshabilitada', async () => {
    await open();
    const select = screen.getByLabelText('Ciudad preferida');
    expect(select).toBeEnabled();
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Sin ciudad preferida', ...preferredCities]);
    expect(select).toHaveValue('');
  });

  it('elegir una ciudad la guarda enviando solo ese campo', async () => {
    const calls = capturePatch();
    const user = userEvent.setup();
    await open();
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), 'Cali');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    expect(await screen.findByText('Guardamos tus datos.')).toBeInTheDocument();
    expect(calls).toEqual([{ preferredCity: 'Cali' }]);
    // La sesión ya la tiene: al volver a abrir la página sigue elegida
    expect(screen.getByLabelText('Ciudad preferida')).toHaveValue('Cali');
  });

  it('quitar la ciudad envía null', async () => {
    const calls = capturePatch();
    const user = userEvent.setup();
    await open();
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), 'Bogotá');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    await screen.findByText('Guardamos tus datos.');
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), '');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ preferredCity: null });
  });

  it('nombre y ciudad cambiados a la vez van en un solo envío', async () => {
    const calls = capturePatch();
    const user = userEvent.setup();
    await open();
    const input = screen.getByLabelText('Nombre y apellido');
    await user.clear(input);
    await user.type(input, 'Camila Pérez');
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), 'Medellín');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    await screen.findByText('Guardamos tus datos.');
    expect(calls).toEqual([{ fullName: 'Camila Pérez', preferredCity: 'Medellín' }]);
  });

  it('solo cambiar el nombre no toca la ciudad', async () => {
    const calls = capturePatch();
    const user = userEvent.setup();
    await open();
    await user.type(screen.getByLabelText('Nombre y apellido'), ' Z');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }));
    await screen.findByText('Guardamos tus datos.');
    expect(calls).toEqual([{ fullName: `${buyer.fullName} Z` }]);
  });

  it('con cambios solo en la ciudad no exige revisar el nombre y vuelve a deshabilitar guardar', async () => {
    const user = userEvent.setup();
    await open();
    const save = screen.getByRole('button', { name: /Guardar cambios/ });
    expect(save).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), 'Barranquilla');
    expect(save).toBeEnabled();
    await user.selectOptions(screen.getByLabelText('Ciudad preferida'), '');
    expect(save).toBeDisabled();
  });
});

describe('Mi cuenta: cambiar la contraseña', () => {
  const fill = async (user, current, next, confirm = next) => {
    await user.type(screen.getByLabelText('Contraseña actual'), current);
    await user.type(screen.getByLabelText('Nueva contraseña'), next);
    await user.type(screen.getByLabelText('Confirmar nueva contraseña'), confirm);
    await user.click(screen.getByRole('button', { name: /Actualizar contraseña/ }));
  };

  it('cada campo tiene un ojo para ver lo que se escribe', async () => {
    const user = userEvent.setup();
    await open();
    for (const [field, toggle] of [
      ['Contraseña actual', 'contraseña actual'],
      ['Nueva contraseña', 'contraseña nueva'],
      ['Confirmar nueva contraseña', 'confirmación de la contraseña nueva'],
    ]) {
      const input = screen.getByLabelText(field);
      await user.type(input, 'Secreta12345');
      expect(input).toHaveAttribute('type', 'password');
      await user.click(screen.getByRole('button', { name: `Mostrar ${toggle}` }));
      expect(input).toHaveAttribute('type', 'text');
      expect(input).toHaveValue('Secreta12345');
      await user.click(screen.getByRole('button', { name: `Ocultar ${toggle}` }));
      expect(input).toHaveAttribute('type', 'password');
    }
  });

  it('cambia la contraseña y limpia el formulario', async () => {
    const user = userEvent.setup();
    await open();
    await fill(user, buyer.password, 'Nueva12345');
    expect(await screen.findByText('Actualizamos tu contraseña.')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('');
  });

  it('una contraseña actual incorrecta se avisa en su campo y no cierra la sesión', async () => {
    const user = userEvent.setup();
    await open();
    await fill(user, 'Equivocada1', 'Nueva12345');
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument();
  });

  it('valida la nueva contraseña y la confirmación antes de enviar', async () => {
    const user = userEvent.setup();
    await open();
    await fill(user, buyer.password, 'corta', 'otra');
    expect(await screen.findByText(/entre 8 y 72 caracteres, con una letra/)).toBeInTheDocument();
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
  });

  it('pide la contraseña actual', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /Actualizar contraseña/ }));
    expect(await screen.findByText('Escribe tu contraseña actual.')).toBeInTheDocument();
  });

  it('un límite de intentos se muestra como aviso del formulario', async () => {
    server.use(
      http.post(route('/me/password'), () =>
        HttpResponse.json(
          { code: 'RATE_LIMITED', message: 'x', details: null, requestId: 'r' },
          { status: 429 },
        ),
      ),
    );
    const user = userEvent.setup();
    await open();
    await fill(user, buyer.password, 'Nueva12345');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('Mi cuenta: eliminar la cuenta', () => {
  const zone = () => within(screen.getByRole('region', { name: 'Eliminar cuenta' }));
  const confirmDialog = () => within(screen.getByRole('dialog'));
  const askToDelete = async (user, password) => {
    await user.click(zone().getByRole('button', { name: /Eliminar mi cuenta/ }));
    if (password) await user.type(confirmDialog().getByLabelText('Contraseña'), password);
    await user.click(confirmDialog().getByRole('button', { name: 'Eliminar mi cuenta' }));
  };

  it('enlaza la política de privacidad', async () => {
    await open();
    expect(zone().getByRole('link', { name: 'Política de Privacidad' })).toHaveAttribute(
      'href',
      '/privacidad',
    );
  });

  it('pide la contraseña, elimina la cuenta y lleva al inicio como visitante', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await askToDelete(user, buyer.password);
    expect(await screen.findByText('Eliminamos tu cuenta.')).toBeInTheDocument();
    expect(location(router)).toBe('/');
    expect(screen.getAllByRole('link', { name: 'Ingresar' }).length).toBeGreaterThan(0);
  });

  it('con la contraseña incorrecta avisa y conserva la cuenta', async () => {
    const user = userEvent.setup();
    await open();
    await askToDelete(user, 'Equivocada1');
    expect(await screen.findByText('La contraseña no es correcta.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument();
  });

  it('una cuenta de vendedor se redirige a soporte', async () => {
    const user = userEvent.setup();
    await open(seller);
    await askToDelete(user, seller.password);
    expect(
      await screen.findByText('Las cuentas de vendedor se eliminan por medio de soporte.'),
    ).toBeInTheDocument();
  });

  it('sin escribir la contraseña no envía nada', async () => {
    const user = userEvent.setup();
    await open();
    await askToDelete(user, '');
    expect(await screen.findByText('Escribe tu contraseña para confirmar.')).toBeInTheDocument();
  });

  it('cancelar cierra la confirmación sin tocar la cuenta', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(zone().getByRole('button', { name: /Eliminar mi cuenta/ }));
    await user.click(confirmDialog().getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Mi cuenta: acceso', () => {
  it('sin sesión lleva a ingresar y vuelve después de entrar', async () => {
    const { router } = renderApp('/cuenta');
    await screen.findByRole('heading', { level: 1, name: 'Ingresar a tu cuenta' });
    expect(location(router)).toBe('/ingresar?next=%2Fcuenta');
  });
});
