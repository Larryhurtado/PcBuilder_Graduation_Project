import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { demoUsers, signInMock } from '../../mocks/auth.js';
import { stores } from '../../mocks/data.js';
import { server } from '../../mocks/node.js';
import { renderApp } from '../../test/utils.jsx';

const [, seller] = demoUsers;
const route = (path) => `*/api/v1${path}`;

const status = (value) =>
  server.use(
    http.get(route('/seller/verification/status'), () =>
      HttpResponse.json({
        status: value,
        submittedAt: null,
        reviewerNote: null,
        deadlineAt: null,
        canReapplyAt: null,
      }),
    ),
  );
const capturePatch = () => {
  const calls = [];
  server.use(
    http.patch(route('/seller/store'), async ({ request }) => {
      calls.push(await request.clone().json());
      return undefined;
    }),
  );
  return calls;
};

const open = async () => {
  signInMock(seller);
  const utils = renderApp('/vendedor/negocio');
  await screen.findByRole('heading', { level: 1, name: 'Ajustes de tienda' });
  await screen.findByLabelText('Nombre comercial');
  return { ...utils, user: userEvent.setup() };
};
const field = (name) => screen.getByLabelText(name);
const saveButtons = () => screen.getAllByRole('button', { name: /Guardar cambios|Guardando/ });
const rename = async (user, value = 'Tienda Nueva') => {
  await user.clear(field('Nombre comercial'));
  await user.type(field('Nombre comercial'), value);
};

describe('Ajustes de tienda: pantalla', () => {
  it('muestra los datos guardados del negocio', async () => {
    await open();
    expect(document.title).toBe('Ajustes de tienda · PcBuilder');
    expect(field('Nombre comercial')).toHaveValue('TecnoPasarela Cali');
    expect(field('Razón social')).toHaveValue('TecnoPasarela Cali SAS');
    expect(field('NIT')).toHaveValue('900542189-1');
    expect(field('Ciudad y centro comercial')).toHaveValue('cali-pasarela');
    expect(field('Línea móvil de cotizaciones')).toHaveValue(
      stores[0].whatsappE164.replace('+57', ''),
    );
    expect(
      await within(screen.getByRole('main')).findByRole('link', { name: /Verificado/ }),
    ).toHaveAttribute('href', '/vendedor/verificacion');
  });

  it('no inventa datos del prototipo', async () => {
    await open();
    expect(document.body).not.toHaveTextContent(
      /Street View|#9041|Forzar Sync|cada 30 segundos|Sede Validada|Unilago hace|v2\.4/i,
    );
  });

  it('la barra de secciones enlaza a cada bloque', async () => {
    await open();
    const nav = within(screen.getByRole('navigation', { name: 'Secciones' }));
    expect(nav.getByRole('link', { name: /Perfil comercial/ })).toHaveAttribute('href', '#perfil');
    expect(nav.getByRole('link', { name: /Ubicación/ })).toHaveAttribute('href', '#ubicacion');
    expect(nav.getByRole('link', { name: /WhatsApp y horario/ })).toHaveAttribute(
      'href',
      '#whatsapp',
    );
    expect(nav.getByRole('link', { name: /Preferencias de inventario/ })).toHaveAttribute(
      'href',
      '#inventario',
    );
    expect(nav.getByRole('link', { name: /Seguridad y accesos/ })).toHaveAttribute(
      'href',
      '#seguridad',
    );
  });

  it('sin número de soporte configurado, "Contactar" está deshabilitado', async () => {
    server.use(http.get(route('/support'), () => HttpResponse.json({ whatsappE164: null })));
    await open();
    expect(screen.getByRole('button', { name: 'Contactar' })).toBeDisabled();
  });

  it('con número de soporte, "Contactar por WhatsApp" abre el chat de soporte', async () => {
    server.use(
      http.get(route('/support'), () => HttpResponse.json({ whatsappE164: '+573001234567' })),
    );
    await open();
    const link = await screen.findByRole('link', { name: 'Contactar por WhatsApp' });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/573001234567\?text=/);
    expect(link).toHaveAttribute('target', '_blank');
  });
  it('si no carga el negocio ofrece reintentar', async () => {
    server.use(http.get(route('/seller/store'), () => HttpResponse.error()));
    signInMock(seller);
    renderApp('/vendedor/negocio');
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('Ajustes de tienda: razón social y NIT', () => {
  it('con el negocio verificado están bloqueados y lo explican', async () => {
    await open();
    expect(field('Razón social')).toBeDisabled();
    expect(field('NIT')).toBeDisabled();
    expect(screen.getByText(/contacta a soporte/)).toBeInTheDocument();
  });

  it('sin enviar la verificación se pueden editar', async () => {
    status('not_submitted');
    await open();
    await waitFor(() => expect(field('NIT')).toBeEnabled());
    expect(field('Razón social')).toBeEnabled();
  });
});

describe('Ajustes de tienda: guardar', () => {
  it('sin cambios no deja guardar ni descartar', async () => {
    await open();
    for (const button of saveButtons()) expect(button).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Descartar' })[0]).toBeDisabled();
    expect(screen.getByText('No hay cambios por guardar.')).toBeInTheDocument();
  });

  it('guarda solo el campo cambiado y avisa', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await rename(user);
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument();
    await user.click(saveButtons()[0]);
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(calls).toEqual([{ tradeName: 'Tienda Nueva' }]);
    await waitFor(() =>
      expect(screen.getByText('No hay cambios por guardar.')).toBeInTheDocument(),
    );
    expect(field('Nombre comercial')).toHaveValue('Tienda Nueva');
  });

  it('el botón de abajo también guarda', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.clear(field('Descripción'));
    await user.type(field('Descripción'), 'Especialistas en ensamble');
    await user.click(saveButtons().at(-1));
    await screen.findByText('Cambios guardados.');
    expect(calls).toEqual([{ description: 'Especialistas en ensamble' }]);
  });

  it('el celular se envía con +57 y la ubicación cambia ciudad y centro comercial', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.clear(field('Línea móvil de cotizaciones'));
    await user.type(field('Línea móvil de cotizaciones'), '310 845 9201');
    await user.selectOptions(field('Ciudad y centro comercial'), 'bogota-unilago');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls).toEqual([
      {
        whatsappE164: '+573108459201',
        city: 'Bogotá',
        department: 'Bogotá D.C.',
        commercialCenter: 'C.C. Unilago',
      },
    ]);
  });

  it('"Otra ubicación" pide ciudad y departamento', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.selectOptions(field('Ciudad y centro comercial'), 'other');
    await user.click(saveButtons()[0]);
    expect(await screen.findByText('Escribe la ciudad')).toBeInTheDocument();
    expect(screen.getByText('Escribe el departamento')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.type(field('Ciudad'), 'Pereira');
    await user.type(field('Departamento'), 'Risaralda');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls).toEqual([{ city: 'Pereira', department: 'Risaralda', commercialCenter: null }]);
  });

  it('valida antes de enviar y marca los campos con error', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.clear(field('Nombre comercial'));
    await user.clear(field('Línea móvil de cotizaciones'));
    await user.type(field('Línea móvil de cotizaciones'), '123');
    await user.click(saveButtons()[0]);
    expect(await screen.findByText('Escribe el nombre comercial de tu tienda')).toBeInTheDocument();
    expect(
      screen.getByText('Celular colombiano: 10 dígitos que empiezan en 3'),
    ).toBeInTheDocument();
    expect(field('Nombre comercial')).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toHaveLength(0);
  });

  it('Descartar devuelve el formulario a lo guardado', async () => {
    const { user } = await open();
    await rename(user);
    await user.click(screen.getAllByRole('button', { name: 'Descartar' })[0]);
    expect(field('Nombre comercial')).toHaveValue('TecnoPasarela Cali');
    expect(screen.getByText('No hay cambios por guardar.')).toBeInTheDocument();
  });

  it('si el servidor falla muestra el error y deja reintentar', async () => {
    server.use(
      http.patch(route('/seller/store'), () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const { user } = await open();
    await rename(user);
    await user.click(saveButtons()[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Ocurrió un error inesperado');
    expect(saveButtons()[0]).toBeEnabled();
    expect(field('Nombre comercial')).toHaveValue('Tienda Nueva');
  });

  it('mientras guarda deshabilita los botones', async () => {
    let release;
    server.use(
      http.patch(route('/seller/store'), async () => {
        await new Promise((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'x', details: null, requestId: 'r' },
          { status: 500 },
        );
      }),
    );
    const { user } = await open();
    await rename(user);
    await user.click(saveButtons()[0]);
    await waitFor(() => expect(saveButtons()[0]).toBeDisabled());
    expect(saveButtons()[0]).toHaveTextContent('Guardando…');
    release();
    await screen.findByRole('alert');
  });
});

describe('Ajustes de tienda: datos que faltan para verificar', () => {
  const incompleteStore = (patch) =>
    server.use(
      http.get(route('/seller/store'), () =>
        HttpResponse.json({
          store: {
            id: 'f0000000-0000-4000-8000-000000000009',
            legalName: 'Mi Empresa SAS',
            tradeName: 'Mi Empresa',
            nit: null,
            description: null,
            logoUrl: null,
            whatsappE164: null,
            department: null,
            city: null,
            address: null,
            commercialCenter: null,
            latitude: null,
            longitude: null,
            openingHours: null,
            isVerified: false,
            ...patch,
          },
        }),
      ),
    );

  it('avisa qué falta y enlaza a la verificación', async () => {
    incompleteStore({});
    status('not_submitted');
    await open();
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('NIT, WhatsApp de ventas, Ciudad y departamento, Dirección');
    expect(within(note).getByRole('link', { name: /Ver estado de verificación/ })).toHaveAttribute(
      'href',
      '/vendedor/verificacion',
    );
    expect(field('Ciudad y centro comercial')).toHaveValue('');
  });

  it('no avisa con el negocio completo', async () => {
    await open();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});

describe('Ajustes de tienda: seguridad y accesos', () => {
  const security = () => within(screen.getByRole('region', { name: 'Seguridad' }));
  const fill = async (user, current, next, confirm = next) => {
    await user.type(screen.getByLabelText('Contraseña actual'), current);
    await user.type(screen.getByLabelText('Nueva contraseña'), next);
    await user.type(screen.getByLabelText('Confirmar nueva contraseña'), confirm);
    await user.click(security().getByRole('button', { name: /Actualizar contraseña/ }));
  };

  it('la sección tiene su propio formulario, fuera del de la tienda', async () => {
    await open();
    const section = screen.getByRole('region', { name: 'Seguridad' });
    expect(section.closest('form')).toBeNull();
    expect(section.querySelector('form')).not.toBeNull();
    const storeForm = screen.getAllByRole('button', { name: /Guardar cambios/ })[0].closest('form');
    expect(storeForm).not.toBeNull();
    expect(storeForm.contains(section)).toBe(false);
  });

  it('cambia la contraseña de la cuenta del vendedor', async () => {
    const user = userEvent.setup();
    await open();
    await fill(user, seller.password, 'Nueva12345');
    expect(await screen.findByText('Actualizamos tu contraseña.')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('');
  });

  it('con la contraseña actual incorrecta avisa en su campo', async () => {
    const user = userEvent.setup();
    await open();
    await fill(user, 'Equivocada1', 'Nueva12345');
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
  });

  it('guardar los datos de la tienda no toca la contraseña ni al revés', async () => {
    const calls = capturePatch();
    const user = userEvent.setup();
    await open();
    await fill(user, seller.password, 'Nueva12345');
    await screen.findByText('Actualizamos tu contraseña.');
    expect(calls).toHaveLength(0);
  });
});

const day = (name) => ({
  open: screen.getByLabelText(`${name}: abierto`),
  from: () => screen.getByLabelText(`${name}: hora de apertura`),
  to: () => screen.getByLabelText(`${name}: hora de cierre`),
});
const setTime = (input, value) => fireEvent.change(input, { target: { value } });

describe('Ajustes de tienda: horario de atención', () => {
  it('sin horario guardado todos los días salen cerrados', async () => {
    await open();
    for (const name of ['Lunes', 'Sábado', 'Domingo']) {
      expect(day(name).open).not.toBeChecked();
    }
    expect(screen.getAllByText('Cerrado')).toHaveLength(7);
  });

  it('abrir un día muestra las horas habituales y guardar envía los 7 días', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.click(day('Lunes').open);
    expect(day('Lunes').from()).toHaveValue('09:00');
    expect(day('Lunes').to()).toHaveValue('18:00');
    setTime(day('Lunes').to(), '17:30');
    await user.click(saveButtons()[0]);
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(calls).toEqual([
      {
        openingHours: {
          monday: { open: '09:00', close: '17:30' },
          tuesday: null,
          wednesday: null,
          thursday: null,
          friday: null,
          saturday: null,
          sunday: null,
        },
      },
    ]);
  });

  it('"Copiar el del lunes" abre toda la semana con el mismo horario', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.click(day('Lunes').open);
    setTime(day('Lunes').from(), '08:00');
    await user.click(screen.getByRole('button', { name: /Copiar el del lunes/ }));
    expect(day('Domingo').open).toBeChecked();
    expect(day('Domingo').from()).toHaveValue('08:00');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0].openingHours.sunday).toEqual({ open: '08:00', close: '18:00' });
    expect(calls[0].openingHours.wednesday).toEqual({ open: '08:00', close: '18:00' });
  });

  it('la nota del horario se guarda junto con los días', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.type(field(/Nota del horario/), 'Festivos cerrado');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0].openingHours.notes).toBe('Festivos cerrado');
  });

  it('el cierre debe ser después de la apertura y no deja guardar', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.click(day('Martes').open);
    setTime(day('Martes').to(), '08:00');
    await user.click(saveButtons()[0]);
    expect(
      await screen.findByText('El cierre debe ser después de la apertura'),
    ).toBeInTheDocument();
    expect(day('Martes').to()).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toHaveLength(0);
  });

  it('un horario ya guardado se carga tal cual al volver a abrir', async () => {
    const { user, unmount } = await open();
    await user.click(day('Viernes').open);
    setTime(day('Viernes').from(), '10:00');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    unmount();
    await open();
    expect(day('Viernes').open).toBeChecked();
    expect(day('Viernes').from()).toHaveValue('10:00');
    expect(day('Lunes').open).not.toBeChecked();
    expect(screen.getByText('No hay cambios por guardar.')).toBeInTheDocument();
  });
});

describe('Ajustes de tienda: plantilla de WhatsApp', () => {
  it('muestra cómo se verá el mensaje y los marcadores se reemplazan', async () => {
    const { user } = await open();
    expect(screen.getByLabelText('Así se verá el mensaje')).toHaveTextContent(
      /¿Sigue disponible\?/,
    );
    await user.type(field(/Plantilla del mensaje/), 'Quiero ');
    await user.click(screen.getByRole('button', { name: '{producto}' }));
    await user.type(field(/Plantilla del mensaje/), ' por ');
    await user.click(screen.getByRole('button', { name: '{precio}' }));
    expect(screen.getByLabelText('Así se verá el mensaje')).toHaveTextContent(
      'Quiero AMD Ryzen 5 7600 por 849.000 COP',
    );
  });

  it('guarda la plantilla y vaciarla la quita (null)', async () => {
    const calls = capturePatch();
    const { user } = await open();
    fireEvent.change(field(/Plantilla del mensaje/), {
      target: { value: 'Hola, me interesa {producto}' },
    });
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0]).toEqual({ whatsappTemplate: 'Hola, me interesa {producto}' });
    await user.clear(field(/Plantilla del mensaje/));
    await user.click(saveButtons()[0]);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ whatsappTemplate: null });
  });

  it('rechaza un marcador desconocido antes de enviar', async () => {
    const calls = capturePatch();
    const { user } = await open();
    fireEvent.change(field(/Plantilla del mensaje/), { target: { value: 'Hola {nombre}' } });
    await user.click(saveButtons()[0]);
    expect(await screen.findByText(/No reconozco: .nombre./)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

describe('Ajustes de tienda: contacto y pausa del catálogo', () => {
  it('guarda correo y sitio web, y los vacíos van como null', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.type(field('Correo de contacto'), 'Ventas@Tecno.com');
    await user.type(field('Sitio web'), 'https://tecno.com');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0]).toEqual({ contactEmail: 'ventas@tecno.com', website: 'https://tecno.com' });
    await user.clear(field('Sitio web'));
    await user.click(saveButtons()[0]);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ website: null });
  });

  it('valida el correo y que el sitio empiece por http(s)://', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.type(field('Correo de contacto'), 'sin-arroba');
    await user.type(field('Sitio web'), 'tecno.com');
    await user.click(saveButtons()[0]);
    expect(await screen.findByText(/Escribe un correo válido/)).toBeInTheDocument();
    expect(screen.getByText(/Debe empezar por http/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('pausar el catálogo avisa qué pasa y se guarda con "Guardar cambios"', async () => {
    const calls = capturePatch();
    const { user } = await open();
    const pause = screen.getByRole('switch', { name: 'Pausar catálogo temporalmente' });
    expect(pause).toHaveAttribute('aria-checked', 'false');
    await user.click(pause);
    expect(pause).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/los compradores no ven ninguna de tus ofertas/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0]).toEqual({ catalogPaused: true });
  });
});

describe('Ajustes de tienda: logo', () => {
  const picker = () => screen.getByLabelText('Archivo del logo');
  const png = (size = 1000) => new File([new Uint8Array(size)], 'logo.png', { type: 'image/png' });

  it('sin logo ofrece subirlo; con uno, cambiarlo y quitarlo', async () => {
    const { user } = await open();
    expect(screen.getByRole('button', { name: 'Subir logo' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Quitar logo' })).not.toBeInTheDocument();
    await user.upload(picker(), png());
    expect(await screen.findByText('Logo actualizado.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Cambiar logo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Quitar logo' }));
    expect(await screen.findByText('Logo quitado.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Subir logo' })).toBeInTheDocument();
  });

  it('sube en dos pasos y guarda la clave con PATCH logoKey', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.upload(picker(), png());
    await screen.findByText('Logo actualizado.');
    expect(calls).toHaveLength(1);
    expect(calls[0].logoKey.startsWith('logos/')).toBe(true);
  });

  it('rechaza un archivo que no es JPG ni PNG sin llamar a la API', async () => {
    const calls = capturePatch();
    await open();
    fireEvent.change(picker(), {
      target: { files: [new File(['x'], 'logo.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText('El logo debe ser una imagen JPG o PNG.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('rechaza un archivo de más de 5 MB', async () => {
    const { user } = await open();
    await user.upload(picker(), png(5 * 1024 * 1024 + 1));
    expect(await screen.findByText(/pesa más de 5 MB/)).toBeInTheDocument();
  });

  it('si el servidor rechaza la imagen lo dice', async () => {
    server.use(
      http.post(route('/seller/store/logo/presign'), () =>
        HttpResponse.json(
          { code: 'FILE_REJECTED', message: 'x', details: null, requestId: 'r' },
          { status: 422 },
        ),
      ),
    );
    const { user } = await open();
    await user.upload(picker(), png());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('Ajustes de tienda: alertas de bajo stock', () => {
  const toggle = () => screen.getByRole('switch', { name: 'Alertas de bajo stock' });

  it('empieza apagada y al encenderla ofrece el umbral sugerido', async () => {
    const { user } = await open();
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByLabelText('Avisarme cuando queden')).not.toBeInTheDocument();
    await user.click(toggle());
    expect(screen.getByLabelText('Avisarme cuando queden')).toHaveValue('5');
  });

  it('guarda el umbral con lowStockThreshold y apagar la alerta lo quita (null)', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.click(toggle());
    await user.clear(screen.getByLabelText('Avisarme cuando queden'));
    await user.type(screen.getByLabelText('Avisarme cuando queden'), '3');
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    expect(calls[0]).toEqual({ lowStockThreshold: 3 });
    await user.click(toggle());
    await user.click(saveButtons()[0]);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ lowStockThreshold: null });
  });

  it('rechaza un umbral fuera de 1 a 1000 sin llamar a la API', async () => {
    const calls = capturePatch();
    const { user } = await open();
    await user.click(toggle());
    await user.clear(screen.getByLabelText('Avisarme cuando queden'));
    await user.type(screen.getByLabelText('Avisarme cuando queden'), '0');
    await user.click(saveButtons()[0]);
    expect(await screen.findByText(/Un número entero de 1 a 1000/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('un umbral ya guardado se carga encendido', async () => {
    const { user, unmount } = await open();
    await user.click(toggle());
    await user.click(saveButtons()[0]);
    await screen.findByText('Cambios guardados.');
    unmount();
    await open();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Avisarme cuando queden')).toHaveValue('5');
    expect(screen.getByText('No hay cambios por guardar.')).toBeInTheDocument();
  });
});
