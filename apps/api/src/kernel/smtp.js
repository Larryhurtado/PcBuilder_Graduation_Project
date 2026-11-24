import nodemailer from 'nodemailer';

/**
 * Correo por SMTP: sirve para Gmail (contraseña de aplicación), Mailjet, SMTP2GO o cualquier
 * servidor SMTP, sin dominio propio. Misma interfaz que los demás adaptadores de correo:
 * `send({ to, subject, text })`, más `verify()` para comprobar la conexión y las credenciales.
 * El puerto 465 usa TLS directo; los demás (587) negocian STARTTLS.
 * @param {{
 *   host: string, port?: number, user: string, pass: string,
 *   fromEmail: string, fromName?: string,
 *   transport?: { sendMail: Function, verify: Function },
 * }} options `transport` solo se pasa en pruebas
 */
export function createSmtpEmail({
  host,
  port = 465,
  user,
  pass,
  fromEmail,
  fromName = 'PcBuilder',
  transport,
}) {
  // Google muestra la contraseña de aplicación en grupos de 4 separados por espacios
  const secret = /(^|\.)gmail\.com$/i.test(host) ? pass.replace(/\s+/g, '') : pass;
  const mailer =
    transport ??
    nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass: secret },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    });
  return {
    async send({ to, subject, text }) {
      await mailer.sendMail({
        from: { name: fromName, address: fromEmail },
        to,
        subject,
        text,
      });
    },
    /** Lanza un error si no se puede conectar o las credenciales no sirven. */
    async verify() {
      await mailer.verify();
    },
  };
}
