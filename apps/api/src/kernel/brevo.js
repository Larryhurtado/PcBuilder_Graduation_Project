/**
 * Correo con Brevo (plan gratuito: 300 correos al día, sin dominio propio: basta verificar el
 * correo del remitente en su panel). Usa su API HTTP, sin librerías. Misma interfaz que los
 * demás adaptadores de correo: `send({ to, subject, text })`.
 * @param {{ apiKey: string, fromEmail: string, fromName?: string, fetchImpl?: typeof fetch }} options
 */
export function createBrevoEmail({ apiKey, fromEmail, fromName = 'PcBuilder', fetchImpl = fetch }) {
  return {
    async send({ to, subject, text }) {
      const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: to }],
          subject,
          textContent: text,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(`Brevo respondió ${response.status}: ${body?.message ?? 'sin detalle'}`);
      }
    },
  };
}
