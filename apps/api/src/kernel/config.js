import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    // Sin DATABASE_URL la API arranca, pero /ready responde 503.
    DATABASE_URL: z.string().min(1).optional(),
    // Lista de orígenes permitidos separados por coma.
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    // Secreto para anonimizar la sesión de las métricas. Sin él se genera uno al arrancar.
    ANALYTICS_SECRET: z.string().min(16).optional(),
    // Secreto con el que se firman los tokens de acceso. Sin él se genera uno al arrancar
    // (las sesiones no sobreviven a un reinicio); en producción es obligatorio.
    JWT_SECRET: z.string().min(32).optional(),
    // Dirección del frontend, para los enlaces de los correos. Por defecto, el primer CORS_ORIGIN.
    WEB_URL: z.string().url().optional(),
    // Cuántos proxies hay delante de la API (Nginx, el del proveedor…). Sin esto, detrás de un proxy
    // todas las personas comparten la IP del proxy y se bloquean entre sí en los límites de intentos.
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    // Número de soporte por WhatsApp de la plataforma (E.164, p. ej. +573001234567).
    SUPPORT_WHATSAPP_E164: z
      .string()
      .regex(/^\+573\d{9}$/, 'Debe ser un celular colombiano en formato +573XXXXXXXXX')
      .optional(),
    // Carpeta donde se guardan las fotos subidas. Por defecto `storage/` en la raíz del repositorio.
    STORAGE_DIR: z.string().min(1).optional(),
    // Fotos en Cloudinary. Con las tres variables las fotos se guardan allí; sin ellas, en disco.
    CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
    CLOUDINARY_API_KEY: z.string().min(1).optional(),
    CLOUDINARY_API_SECRET: z.string().min(1).optional(),
    // Correo con Brevo. Con BREVO_API_KEY y MAIL_FROM_EMAIL (remitente verificado en Brevo) se
    // envían correos reales; sin ellas el mensaje se imprime en la consola de la API.
    BREVO_API_KEY: z.string().min(1).optional(),
    MAIL_FROM_EMAIL: z.string().email().optional(),
    // Correo por SMTP (Gmail con contraseña de aplicación, Mailjet, SMTP2GO…): sin dominio propio.
    // Con SMTP_HOST, SMTP_USER y SMTP_PASS se envían correos reales. Si están Brevo y SMTP, gana SMTP.
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    MAIL_FROM_NAME: z.string().min(1).max(60).default('PcBuilder'),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.JWT_SECRET, {
    path: ['JWT_SECRET'],
    message: 'JWT_SECRET es obligatorio en producción',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.WEB_URL, {
    path: ['WEB_URL'],
    message:
      'WEB_URL es obligatorio en producción: es la dirección pública del sitio que va en los correos',
  })
  .refine(
    (env) => {
      const set = [env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET];
      return set.every(Boolean) || set.every((value) => !value);
    },
    {
      path: ['CLOUDINARY_CLOUD_NAME'],
      message:
        'Cloudinary necesita CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET juntas',
    },
  )
  .refine((env) => !env.SMTP_HOST || (env.SMTP_USER && env.SMTP_PASS), {
    path: ['SMTP_HOST'],
    message: 'El correo por SMTP necesita SMTP_HOST, SMTP_USER y SMTP_PASS juntas',
  })
  .refine((env) => !env.SMTP_HOST || env.MAIL_FROM_EMAIL || env.SMTP_USER?.includes('@'), {
    path: ['MAIL_FROM_EMAIL'],
    message: 'Con SMTP_HOST hace falta MAIL_FROM_EMAIL (o que SMTP_USER sea un correo)',
  })
  .refine((env) => !env.BREVO_API_KEY || env.MAIL_FROM_EMAIL, {
    path: ['MAIL_FROM_EMAIL'],
    message: 'Con BREVO_API_KEY hace falta MAIL_FROM_EMAIL (el remitente verificado en Brevo)',
  });

/**
 * Lee y valida las variables de entorno. Lanza un ZodError si alguna es inválida.
 * @param {Record<string, string | undefined>} [env]
 */
export function loadConfig(env = process.env) {
  // Una variable vacía en el .env ("CLAVE=") se trata como no definida
  const defined = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  return schema.parse(defined);
}
