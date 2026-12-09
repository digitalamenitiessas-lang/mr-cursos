// Configuración leída del entorno (.env.local en desarrollo, /etc/mr-cursos/app.env en la VPS).

const env = process.env;

export const PRODUCCION = env.NODE_ENV === 'production';

export const config = {
  appUrl: (env.APP_URL || 'http://localhost:5180').replace(/\/+$/, ''),
  puerto: Number(env.PORT) || 3170,
  host: env.HOST || '127.0.0.1',
  databaseUrl: env.DATABASE_URL || '',

  adminEmail: env.ADMIN_EMAIL || '',
  adminPassword: env.ADMIN_PASSWORD || '',

  resendKey: env.RESEND_API_KEY || '',
  remitente: env.CORREO_REMITENTE || 'Cursos Marco Rossi <cursos@marcorossi.com.ar>',

  stripeKey: env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',

  mpToken: env.MERCADOPAGO_ACCESS_TOKEN || '',
  mpWebhookSecret: env.MERCADOPAGO_WEBHOOK_SECRET || '',
  // El pago de mentira jamás se habilita en producción, aunque la variable esté puesta.
  pagosSimulados: !PRODUCCION && env.PAGOS_SIMULADOS === '1',
  // Etapa de pruebas: se entra eligiendo un rol, sin contraseña. Apagarlo antes de abrir la plataforma al público.
  accesoDemo: env.ACCESO_DEMO === '1',

  openrouterKey: env.OPENROUTER_API_KEY || '',
  // Transcripción de los videos (Whisper): Groq primero (US$ 0,04 la hora), OpenAI de respaldo.
  groqKey: env.GROQ_API_KEY || '',
  openaiKey: env.OPENAI_API_KEY || '',
  /** Sesiones abiertas a la vez por alumno: la más vieja se cierra al entrar desde otro lugar. */
  maxSesiones: Number(env.MAX_SESIONES) || 3,
  /** Gasto de IA (OpenRouter) del mes a partir del cual se avisa por mail. */
  avisoIaUsd: Number(env.AVISO_IA_USD) || 10,
  modeloTutor: env.OPENROUTER_MODEL_TUTOR || 'anthropic/claude-haiku-4.5',
  modeloEditor: env.OPENROUTER_MODEL_EDITOR || 'anthropic/claude-sonnet-4.5',
  tutorMaxDia: Number(env.IA_TUTOR_MAX_DIA) || 30,

  /** Pago por transferencia: se paga al alias o CVU y el comprobante va por WhatsApp; la inscripción la hace el administrador. */
  transferencia: {
    alias: env.TRANSFERENCIA_ALIAS ?? 'dr.marcorossi',
    cvu: env.TRANSFERENCIA_CVU ?? '0000170600027112124123',
    whatsapp: env.TRANSFERENCIA_WHATSAPP ?? '5493813007791', // con código de país, para wa.me
  },

  /** Sello en Bitcoin de los certificados (OpenTimestamps). Prendido en producción; en desarrollo y pruebas, solo con SELLO_BITCOIN=1. */
  selloBitcoin: env.SELLO_BITCOIN ? env.SELLO_BITCOIN === '1' : PRODUCCION,

  // Videos y archivos de las clases (en la VPS, el StateDirectory de systemd).
  archivosDir: env.ARCHIVOS_DIR || (PRODUCCION ? '/var/lib/mr-cursos/archivos' : '.datos-locales/archivos'),
};

export const SEGURO = config.appUrl.startsWith('https://');

/** Qué medios y funciones están disponibles; el frontend lo usa para mostrar u ocultar botones. */
export function capacidades() {
  return {
    stripe: Boolean(config.stripeKey),
    mercadopago: Boolean(config.mpToken),
    simulado: config.pagosSimulados,
    demo: config.accesoDemo,
    google: Boolean(config.googleClientId && config.googleClientSecret),
    ia: Boolean(config.openrouterKey),
    transferencia: config.transferencia.alias || config.transferencia.cvu ? config.transferencia : null,
  };
}
