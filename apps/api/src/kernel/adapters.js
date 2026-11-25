import { createBrevoEmail } from './brevo.js';
import { createCloudinaryStorage } from './cloudinary.js';
import { createConsoleEmail, createMemoryEmail } from './email.js';
import { createSmtpEmail } from './smtp.js';
import { createLocalStorage } from './storage.js';

/**
 * Almacenamiento de fotos según la configuración: Cloudinary si están las tres variables,
 * disco local en caso contrario.
 * @param {ReturnType<import('./config.js').loadConfig>} config
 */
export function defaultStorage(config) {
  if (config.CLOUDINARY_CLOUD_NAME) {
    return createCloudinaryStorage({
      cloudName: config.CLOUDINARY_CLOUD_NAME,
      apiKey: config.CLOUDINARY_API_KEY,
      apiSecret: config.CLOUDINARY_API_SECRET,
    });
  }
  return createLocalStorage({ dir: config.STORAGE_DIR });
}

/**
 * Correo según la configuración: SMTP si está configurado, Brevo si hay clave y remitente; en pruebas, en memoria; y en
 * desarrollo, impreso en la consola de la API (ahí se copia el enlace de recuperación).
 * @param {ReturnType<import('./config.js').loadConfig>} config
 * @param {{ info: Function } | undefined} logger
 */
export function defaultEmail(config, logger) {
  if (config.SMTP_HOST) {
    return createSmtpEmail({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
      fromEmail: config.MAIL_FROM_EMAIL ?? config.SMTP_USER,
      fromName: config.MAIL_FROM_NAME,
    });
  }
  if (config.BREVO_API_KEY) {
    return createBrevoEmail({
      apiKey: config.BREVO_API_KEY,
      fromEmail: config.MAIL_FROM_EMAIL,
      fromName: config.MAIL_FROM_NAME,
    });
  }
  return config.NODE_ENV === 'test' ? createMemoryEmail() : createConsoleEmail({ logger });
}
