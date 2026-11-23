import { describe, expect, it } from 'vitest';
import {
  describeHours,
  draftFromStore,
  hoursDraft,
  hoursPayload,
  identityLocked,
  missingForVerification,
  openStatus,
  parseLowStock,
  toPatch,
  validateDraft,
} from './settings.js';

const store = {
  id: 's1',
  legalName: 'Tecno SAS',
  tradeName: 'Tecno',
  nit: '900542189-1',
  description: null,
  whatsappE164: '+573001112233',
  department: 'Valle del Cauca',
  city: 'Cali',
  address: 'Local 5',
  commercialCenter: 'C.C. Pasarela',
};
const open = { lockedIdentity: false };
const locked = { lockedIdentity: true };

describe('identityLocked', () => {
  it('bloquea razón social y NIT con la verificación en curso, aprobada o suspendida', () => {
    for (const status of ['pending_review', 'approved', 'suspended']) {
      expect(identityLocked(status)).toBe(true);
    }
  });

  it('los deja editar sin enviar, con corrección o rechazado', () => {
    for (const status of ['not_submitted', 'correction_requested', 'rejected', undefined]) {
      expect(identityLocked(status)).toBe(false);
    }
  });
});

describe('draftFromStore', () => {
  it('reconoce la ubicación del selector y quita el +57 del celular', () => {
    expect(draftFromStore(store)).toMatchObject({
      tradeName: 'Tecno',
      nit: '900542189-1',
      whatsapp: '3001112233',
      location: 'cali-pasarela',
      otherCity: '',
      description: '',
    });
  });

  it('una ciudad fuera de la lista pasa a "otra ubicación"', () => {
    const draft = draftFromStore({
      ...store,
      city: 'Pereira',
      department: 'Risaralda',
      commercialCenter: null,
    });
    expect(draft).toMatchObject({
      location: 'other',
      otherCity: 'Pereira',
      otherDepartment: 'Risaralda',
    });
  });

  it('una tienda sin datos queda en blanco', () => {
    const draft = draftFromStore({
      ...store,
      nit: null,
      whatsappE164: null,
      city: null,
      department: null,
      address: null,
      commercialCenter: null,
    });
    expect(draft).toMatchObject({ nit: '', whatsapp: '', location: '', address: '' });
  });
});

describe('validateDraft', () => {
  const ok = draftFromStore(store);

  it('un borrador igual a lo guardado es válido', () => {
    expect(validateDraft(ok, open)).toEqual({});
  });

  it('valida el nombre comercial', () => {
    expect(validateDraft({ ...ok, tradeName: ' a ' }, open).tradeName).toMatch(/nombre comercial/);
    expect(validateDraft({ ...ok, tradeName: 'x'.repeat(121) }, open).tradeName).toMatch(/120/);
  });

  it('valida razón social y NIT solo si la identidad está abierta', () => {
    const bad = { ...ok, legalName: '', nit: '12' };
    expect(Object.keys(validateDraft(bad, open))).toEqual(['legalName', 'nit']);
    expect(validateDraft(bad, locked)).toEqual({});
  });

  it('el NIT acepta puntos y espacios', () => {
    expect(validateDraft({ ...ok, nit: '900.542.189-1' }, open)).toEqual({});
    expect(validateDraft({ ...ok, nit: '900 542 189-1' }, open)).toEqual({});
  });

  it('valida el celular colombiano', () => {
    expect(validateDraft({ ...ok, whatsapp: '300 111-2233' }, open)).toEqual({});
    expect(validateDraft({ ...ok, whatsapp: '2001112233' }, open).whatsapp).toBeTruthy();
    expect(validateDraft({ ...ok, whatsapp: '30011' }, open).whatsapp).toBeTruthy();
  });

  it('limita descripción y dirección, y pide ciudad y departamento de "otra ubicación"', () => {
    expect(validateDraft({ ...ok, description: 'x'.repeat(1001) }, open).description).toBeTruthy();
    expect(validateDraft({ ...ok, address: 'ab' }, open).address).toBeTruthy();
    const other = validateDraft(
      { ...ok, location: 'other', otherCity: '', otherDepartment: '' },
      open,
    );
    expect(Object.keys(other)).toEqual(['otherCity', 'otherDepartment']);
  });

  it('los datos de verificación pueden seguir en blanco mientras no se escriban', () => {
    const blank = { ...ok, nit: '', whatsapp: '', address: '' };
    expect(validateDraft(blank, open)).toEqual({});
  });
});

describe('toPatch', () => {
  const base = draftFromStore(store);

  it('sin cambios no envía nada', () => {
    expect(toPatch(base, store, open)).toEqual({});
  });

  it('envía solo lo que cambió', () => {
    expect(toPatch({ ...base, tradeName: ' Nuevo ' }, store, open)).toEqual({ tradeName: 'Nuevo' });
    expect(toPatch({ ...base, address: 'Local 9' }, store, open)).toEqual({ address: 'Local 9' });
  });

  it('normaliza NIT y celular', () => {
    expect(toPatch({ ...base, nit: '900.111.222-3' }, store, open)).toEqual({ nit: '900111222-3' });
    expect(toPatch({ ...base, whatsapp: '310 845-9201' }, store, open)).toEqual({
      whatsappE164: '+573108459201',
    });
  });

  it('la descripción vacía va como null', () => {
    expect(toPatch({ ...base, description: 'Hola' }, store, open)).toEqual({ description: 'Hola' });
    const withText = { ...store, description: 'Hola' };
    expect(toPatch({ ...draftFromStore(withText), description: '  ' }, withText, open)).toEqual({
      description: null,
    });
  });

  it('con la identidad bloqueada ignora razón social y NIT', () => {
    expect(toPatch({ ...base, legalName: 'Otra SAS', nit: '900111222-3' }, store, locked)).toEqual(
      {},
    );
  });

  it('cambiar la ubicación envía ciudad, departamento y centro comercial', () => {
    expect(toPatch({ ...base, location: 'bogota-unilago' }, store, open)).toEqual({
      city: 'Bogotá',
      department: 'Bogotá D.C.',
      commercialCenter: 'C.C. Unilago',
    });
    expect(
      toPatch(
        { ...base, location: 'other', otherCity: 'Pereira', otherDepartment: 'Risaralda' },
        store,
        open,
      ),
    ).toEqual({ city: 'Pereira', department: 'Risaralda', commercialCenter: null });
  });

  it('un centro comercial que no está en la lista se conserva si no se toca la ubicación', () => {
    const custom = { ...store, city: 'Cali', commercialCenter: 'C.C. Propio' };
    const draft = { ...draftFromStore(custom), tradeName: 'Otro nombre' };
    expect(draft.location).toBe('other');
    expect(toPatch(draft, custom, open)).toEqual({ tradeName: 'Otro nombre' });
  });

  it('no envía datos en blanco que la API no acepta vacíos', () => {
    const empty = { ...store, nit: null, whatsappE164: null, address: null };
    const blank = { ...draftFromStore(empty) };
    expect(toPatch(blank, empty, open)).toEqual({});
  });
});

describe('missingForVerification', () => {
  it('lista los datos que faltan', () => {
    expect(missingForVerification(store)).toEqual([]);
    expect(
      missingForVerification({
        ...store,
        nit: null,
        whatsappE164: null,
        city: null,
        address: null,
      }),
    ).toEqual(['NIT', 'WhatsApp de ventas', 'Ciudad y departamento', 'Dirección']);
  });
});

describe('horario de atención', () => {
  const saved = {
    monday: { open: '09:00', close: '18:00' },
    sunday: null,
    notes: 'Festivos cerrado',
  };

  it('un día ausente o null se edita como cerrado, con las horas habituales listas', () => {
    const hours = hoursDraft(saved);
    expect(hours.days.monday).toEqual({ open: true, from: '09:00', to: '18:00' });
    expect(hours.days.sunday).toEqual({ open: false, from: '09:00', to: '18:00' });
    expect(hours.days.tuesday.open).toBe(false);
    expect(hours.notes).toBe('Festivos cerrado');
    expect(hoursDraft(null).notes).toBe('');
  });

  it('hoursPayload manda los 7 días: { open, close } o null, y la nota solo si hay', () => {
    const payload = hoursPayload(hoursDraft(saved));
    expect(Object.keys(payload)).toEqual([
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
      'notes',
    ]);
    expect(payload.monday).toEqual({ open: '09:00', close: '18:00' });
    expect(payload.tuesday).toBeNull();
    expect(hoursPayload(hoursDraft(null))).not.toHaveProperty('notes');
  });

  it('describeHours lista solo los días con información y la nota', () => {
    expect(describeHours(null)).toBeNull();
    expect(describeHours({})).toBeNull();
    const view = describeHours(saved);
    expect(view.rows).toEqual([
      { key: 'monday', label: 'Lunes', text: '09:00 – 18:00' },
      { key: 'sunday', label: 'Domingo', text: 'Cerrado' },
    ]);
    expect(view.notes).toBe('Festivos cerrado');
    expect(describeHours({ notes: 'Solo con cita' })).toEqual({ rows: [], notes: 'Solo con cita' });
  });

  it('abrir un día sin horas o con el cierre antes de la apertura es un error', () => {
    const draft = draftFromStore({ ...store, openingHours: null });
    draft.hours.days.friday = { open: true, from: '', to: '18:00' };
    draft.hours.days.monday = { open: true, from: '18:00', to: '09:00' };
    draft.hours.days.tuesday = { open: true, from: '09:00', to: '09:00' };
    const errors = validateDraft(draft, open);
    expect(errors['hours.friday']).toMatch(/apertura y la de cierre/);
    expect(errors['hours.monday']).toMatch(/después de la apertura/);
    expect(errors['hours.tuesday']).toMatch(/después de la apertura/);
  });

  it('un día cerrado no se valida y la nota se limita a 200 caracteres', () => {
    const draft = draftFromStore({ ...store, openingHours: null });
    draft.hours.days.monday = { open: false, from: '18:00', to: '09:00' };
    expect(validateDraft(draft, open)).toEqual({});
    draft.hours.notes = 'x'.repeat(201);
    expect(validateDraft(draft, open).hoursNotes).toMatch(/200/);
  });

  it('sin tocar el horario no se envía; al cambiarlo se envía completo', () => {
    const withHours = { ...store, openingHours: saved };
    expect(toPatch(draftFromStore(withHours), withHours, open)).toEqual({});
    const draft = draftFromStore(withHours);
    draft.hours.days.monday.to = '17:00';
    expect(toPatch(draft, withHours, open).openingHours.monday).toEqual({
      open: '09:00',
      close: '17:00',
    });
  });
});

describe('plantilla, contacto y pausa en el borrador', () => {
  it('toPatch envía solo lo que cambió y null para quitar', () => {
    const base = {
      ...store,
      whatsappTemplate: 'Hola',
      contactEmail: 'a@b.co',
      website: 'https://b.co',
    };
    const draft = draftFromStore(base);
    expect(toPatch(draft, base, open)).toEqual({});
    draft.whatsappTemplate = '';
    draft.contactEmail = 'NUEVO@B.CO';
    draft.catalogPaused = true;
    expect(toPatch(draft, base, open)).toEqual({
      whatsappTemplate: null,
      contactEmail: 'nuevo@b.co',
      catalogPaused: true,
    });
  });

  it('valida los marcadores de la plantilla, el correo y el sitio web', () => {
    const draft = draftFromStore(store);
    draft.whatsappTemplate = 'Hola {producto} {nombre}';
    draft.contactEmail = 'sin-arroba';
    draft.website = 'ftp://tienda.com';
    const errors = validateDraft(draft, open);
    expect(errors.whatsappTemplate).toMatch(/\{nombre\}/);
    expect(errors.contactEmail).toBeDefined();
    expect(errors.website).toBeDefined();
    draft.whatsappTemplate = 'Hola {producto} a {precio} en {plataforma}';
    draft.contactEmail = 'ventas@tienda.com';
    draft.website = 'https://tienda.com/catalogo';
    expect(validateDraft(draft, open)).toEqual({});
  });

  it('limita la plantilla a 300 caracteres y exige un dominio en el sitio web', () => {
    const draft = draftFromStore(store);
    draft.whatsappTemplate = 'x'.repeat(301);
    draft.website = 'https://localhost';
    const errors = validateDraft(draft, open);
    expect(errors.whatsappTemplate).toMatch(/300/);
    expect(errors.website).toBeDefined();
  });
});

describe('bajo stock', () => {
  it('parseLowStock acepta enteros de 1 a 1000', () => {
    expect(parseLowStock('5')).toBe(5);
    expect(parseLowStock(' 1000 ')).toBe(1000);
    for (const bad of ['', '0', '1001', '-2', '2,5', 'x']) expect(parseLowStock(bad)).toBeNull();
  });

  it('el borrador lee el umbral guardado y propone 5 si no hay', () => {
    const on = draftFromStore({ ...store, lowStockThreshold: 12 });
    expect([on.lowStockOn, on.lowStock]).toEqual([true, '12']);
    const off = draftFromStore({ ...store, lowStockThreshold: null });
    expect([off.lowStockOn, off.lowStock]).toEqual([false, '5']);
    expect(draftFromStore(store).lowStockOn).toBe(false);
  });

  it('toPatch envía el umbral solo si cambió y null al apagarlo', () => {
    const saved = { ...store, lowStockThreshold: 8 };
    expect(toPatch(draftFromStore(saved), saved, open)).toEqual({});
    const edited = draftFromStore(saved);
    edited.lowStock = '10';
    expect(toPatch(edited, saved, open)).toEqual({ lowStockThreshold: 10 });
    edited.lowStockOn = false;
    expect(toPatch(edited, saved, open)).toEqual({ lowStockThreshold: null });
    expect(toPatch(draftFromStore(store), store, open)).toEqual({});
  });

  it('con la alerta encendida valida el umbral; apagada no', () => {
    const draft = draftFromStore(store);
    draft.lowStock = '0';
    expect(validateDraft(draft, open).lowStock).toBeUndefined();
    draft.lowStockOn = true;
    expect(validateDraft(draft, open).lowStock).toMatch(/1 a 1000/);
    draft.lowStock = '7';
    expect(validateDraft(draft, open)).toEqual({});
  });
});

describe('openStatus', () => {
  const week = { monday: { open: '09:00', close: '18:00' }, sunday: null };
  // Hora de Colombia = UTC − 5; el lunes 23 de noviembre de 2026 es lunes allá desde las 05:00Z
  const at = (iso) => new Date(iso);

  it('sin horario no hay estado', () => {
    expect(openStatus(null)).toBeNull();
    expect(openStatus(undefined)).toBeNull();
  });

  it('abierto dentro del horario, y el cierre ya no cuenta como abierto', () => {
    expect(openStatus(week, at('2026-11-23T15:00:00Z'))).toMatchObject({
      state: 'open',
      key: 'monday',
      open: '09:00',
      close: '18:00',
    });
    expect(openStatus(week, at('2026-11-23T14:00:00Z')).state).toBe('open'); // 09:00 justo
    expect(openStatus(week, at('2026-11-23T23:00:00Z')).state).toBe('closed'); // 18:00 justo
  });

  it('antes de la apertura y después del cierre', () => {
    expect(openStatus(week, at('2026-11-23T12:00:00Z')).state).toBe('opens-later');
    expect(openStatus(week, at('2026-11-24T00:30:00Z'))).toMatchObject({
      state: 'closed',
      key: 'monday',
    });
  });

  it('usa el día de Colombia, no el del servidor (a las 23:00 de allá ya es UTC del día siguiente)', () => {
    // 04:00Z del martes es todavía lunes 23:00 en Colombia
    expect(openStatus(week, at('2026-11-24T04:00:00Z')).key).toBe('monday');
    // 05:00Z del martes ya es martes 00:00 en Colombia
    expect(openStatus(week, at('2026-11-24T05:00:00Z')).key).toBe('tuesday');
  });

  it('un día cerrado y un día sin información', () => {
    expect(openStatus(week, at('2026-11-22T15:00:00Z'))).toMatchObject({
      state: 'closed-today',
      key: 'sunday',
    });
    expect(openStatus(week, at('2026-11-25T15:00:00Z'))).toMatchObject({
      state: 'unknown',
      key: 'wednesday',
    });
  });

  it('la medianoche de Colombia se lee como 00:00, no como 24:00', () => {
    const night = { tuesday: { open: '00:00', close: '06:00' } };
    expect(openStatus(night, at('2026-11-24T05:00:00Z')).state).toBe('open');
  });
});
