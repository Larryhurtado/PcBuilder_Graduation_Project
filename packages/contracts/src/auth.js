import { z } from 'zod';

/** Versión vigente de la política de tratamiento de datos que acepta quien se registra (Ley 1581/2012). */
export const PRIVACY_POLICY_VERSION = '2026-01';

export const userRoleValues = ['buyer', 'seller', 'admin'];

/** Ciudades que se pueden elegir como preferidas. Se amplía aquí, sin tocar la base de datos. */
export const preferredCities = ['Cali', 'Bogotá', 'Barranquilla', 'Medellín'];

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Correo electrónico no válido');

/** Mínimo 8 caracteres, con al menos una letra y un número. */
const password = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(72, 'Máximo 72 caracteres')
  .regex(/[A-Za-z]/, 'Debe incluir al menos una letra')
  .regex(/[0-9]/, 'Debe incluir al menos un número');

export const registerBodySchema = z.strictObject({
  email,
  password,
  fullName: z.string().trim().min(2).max(120),
  /** El consentimiento es obligatorio y explícito. */
  acceptTerms: z.literal(true, { error: 'Debes aceptar el tratamiento de datos' }),
});

export const loginBodySchema = z.strictObject({
  email,
  // En el login no se vuelven a exigir las reglas de formato de la contraseña
  password: z.string().min(1).max(72),
});

/**
 * Recuperar contraseña, paso 1: solo el correo. La API responde 200 igual exista o no la cuenta,
 * para no revelar qué correos están registrados.
 */
export const forgotBodySchema = z.strictObject({ email });

/**
 * Recuperar contraseña, paso 2: el token del enlace del correo (un solo uso) y la contraseña nueva,
 * con las mismas reglas del registro.
 */
export const resetBodySchema = z.strictObject({
  token: z.string().trim().min(1).max(200),
  password,
});

export const userSchema = z.object({
  id: z.guid(),
  email: z.string(),
  fullName: z.string(),
  role: z.enum(userRoleValues),
  /** Ciudad preferida del comprador; `null` si no eligió. Opcional para no romper respuestas anteriores. */
  preferredCity: z.enum(preferredCities).nullish(),
});

/** Respuesta de register, login y refresh. El token de refresco viaja solo en la cookie. */
export const authResponseSchema = z.object({
  accessToken: z.string(),
  /** Segundos de vigencia del token de acceso. */
  expiresIn: z.number().int().positive(),
  user: userSchema,
});

export const meResponseSchema = z.object({ user: userSchema });

/**
 * PATCH /me: el nombre y/o la ciudad preferida (`null` la quita). Debe venir al menos un campo;
 * una ciudad fuera de la lista da 422.
 */
export const updateMeBodySchema = z
  .strictObject({
    fullName: z.string().trim().min(2).max(120),
    preferredCity: z.enum(preferredCities).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Envía al menos un campo' });

/** POST /me/password: la contraseña actual y la nueva (con las reglas del registro). */
export const changePasswordBodySchema = z.strictObject({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});

/** DELETE /me: la contraseña como confirmación. */
export const deleteAccountBodySchema = z.strictObject({
  password: z.string().min(1).max(72),
});
