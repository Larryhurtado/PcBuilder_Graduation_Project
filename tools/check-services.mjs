// Comprueba los servicios externos configurados en el .env (Cloudinary y Brevo) sin tocar datos
// reales: sube y borra una imagen de prueba y consulta la cuenta y el remitente de Brevo.
// Para probar también el envío real: npm run check:services -- --send correo@donde.quieras
// Nunca imprime claves ni secretos.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrevoEmail } from '../apps/api/src/kernel/brevo.js';
import { createSmtpEmail } from '../apps/api/src/kernel/smtp.js';
import { createCloudinaryStorage } from '../apps/api/src/kernel/cloudinary.js';
import { loadConfig } from '../apps/api/src/kernel/config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const ok = (text) => console.log(`  ✔ ${text}`);
const bad = (text) => console.log(`  ✘ ${text}`);
let failures = 0;
const fail = (text) => {
  failures++;
  bad(text);
};

/** PNG de 1×1 píxel. */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error('\nLa configuración del .env no es válida:');
  for (const issue of error.issues ?? [{ message: error.message }])
    console.error(`  - ${issue.message}`);
  process.exit(1);
}

console.log('\nCloudinary (fotos)');
if (!config.CLOUDINARY_CLOUD_NAME) {
  console.log('  — sin configurar: las fotos se guardan en la carpeta storage/ de este equipo.');
  console.log(
    '    Para activarlo agrega al .env: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET.',
  );
} else {
  const storage = createCloudinaryStorage({
    cloudName: config.CLOUDINARY_CLOUD_NAME,
    apiKey: config.CLOUDINARY_API_KEY,
    apiSecret: config.CLOUDINARY_API_SECRET,
  });
  const key = `diagnostico/prueba-${Date.now()}.png`;
  try {
    await storage.put(key, PNG_1X1);
    ok(`subida aceptada (nube "${config.CLOUDINARY_CLOUD_NAME}")`);
    // el CDN puede tardar un instante en publicar la imagen recién subida
    let visible = false;
    for (let attempt = 0; attempt < 5 && !visible; attempt++) {
      visible = await storage.exists(key);
      if (!visible) await new Promise((r) => setTimeout(r, 800));
    }
    if (visible) ok(`la imagen responde en el CDN: ${storage.url(key)}`);
    else
      fail(
        'la imagen se subió pero el CDN no la entrega (revisa si la cuenta restringe las entregas públicas)',
      );
    await storage.remove(key);
    ok('imagen de prueba borrada');
  } catch (error) {
    fail(error.message);
    if (/401|Invalid/i.test(error.message)) {
      console.log(
        '    Revisa que CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET sean los de la nube indicada.',
      );
    }
  }
}

console.log(
  config.SMTP_HOST ? '\nCorreo por SMTP' : config.BREVO_API_KEY ? '\nBrevo (correo)' : '\nCorreo',
);
if (config.SMTP_HOST) {
  const mailer = createSmtpEmail({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    user: config.SMTP_USER,
    pass: config.SMTP_PASS,
    fromEmail: config.MAIL_FROM_EMAIL ?? config.SMTP_USER,
    fromName: config.MAIL_FROM_NAME,
  });
  try {
    await mailer.verify();
    ok(`conexión y credenciales correctas (${config.SMTP_HOST}:${config.SMTP_PORT})`);
  } catch (error) {
    fail(`${error.message}`);
    console.log(
      '    Con Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=tu correo y SMTP_PASS la contraseña de aplicación (no la de tu cuenta).',
    );
  }
  const sendIndex = process.argv.indexOf('--send');
  if (sendIndex !== -1) {
    const to = process.argv[sendIndex + 1];
    if (!to?.includes('@')) {
      fail('Uso: npm run check:services -- --send correo@donde.quieras');
    } else {
      try {
        await mailer.send({
          to,
          subject: 'Prueba de correo de PcBuilder',
          text: 'Si lees esto, el envío de correos de PcBuilder funciona.',
        });
        ok(`correo de prueba enviado a ${to}`);
      } catch (error) {
        fail(error.message);
      }
    }
  } else {
    console.log('  (para probar un envío real: npm run check:services -- --send tu@correo.com)');
  }
} else if (!config.BREVO_API_KEY) {
  console.log('  — sin configurar: el correo se imprime en la consola de la API.');
  console.log(
    '    Para activarlo agrega al .env las variables SMTP_* (Gmail) o BREVO_API_KEY y MAIL_FROM_EMAIL.',
  );
} else {
  const headers = { 'api-key': config.BREVO_API_KEY, accept: 'application/json' };
  try {
    const account = await fetch('https://api.brevo.com/v3/account', {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (account.ok) ok('la clave de API es válida');
    else
      fail(
        `Brevo rechazó la clave (HTTP ${account.status}). Genera una nueva en Brevo → SMTP y API → Claves de API.`,
      );

    const senders = await fetch('https://api.brevo.com/v3/senders', {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (senders.ok) {
      const list = (await senders.json()).senders ?? [];
      const mine = list.find(
        (s) => s.email?.toLowerCase() === config.MAIL_FROM_EMAIL.toLowerCase(),
      );
      if (!mine) {
        fail(
          `${config.MAIL_FROM_EMAIL} no está entre tus remitentes. Agrégalo en Brevo → Remitentes y verifícalo.`,
        );
      } else if (mine.active === false) {
        fail(
          `${config.MAIL_FROM_EMAIL} existe pero no está verificado: abre el correo que Brevo le envió y confirma.`,
        );
      } else {
        ok(`remitente verificado: ${config.MAIL_FROM_EMAIL}`);
      }
    }
  } catch (error) {
    fail(error.message);
  }

  const sendIndex = process.argv.indexOf('--send');
  if (sendIndex !== -1) {
    const to = process.argv[sendIndex + 1];
    if (!to?.includes('@')) {
      fail('Uso: npm run check:services -- --send correo@donde.quieras');
    } else {
      try {
        await createBrevoEmail({
          apiKey: config.BREVO_API_KEY,
          fromEmail: config.MAIL_FROM_EMAIL,
          fromName: config.MAIL_FROM_NAME,
        }).send({
          to,
          subject: 'Prueba de correo de PcBuilder',
          text: 'Si lees esto, el envío de correos de PcBuilder funciona.',
        });
        ok(`correo de prueba enviado a ${to}`);
      } catch (error) {
        fail(error.message);
      }
    }
  } else {
    console.log('  (para probar un envío real: npm run check:services -- --send tu@correo.com)');
  }
}

console.log(
  failures ? `\n${failures} problema(s). Corrígelos y vuelve a ejecutar.\n` : '\nTodo en orden.\n',
);
process.exit(failures ? 1 : 0);
