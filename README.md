# Cursos — Estudio Jurídico Marco Rossi

Plataforma de cursos en video con cuentas de alumno, cursos gratuitos y pagos (Stripe y Mercado Pago),
examen final opcional, certificado en PDF verificable por QR, tutor con IA y panel de administración.

## Stack

El mismo esquema que `marcorossi-web` en la VPS:

- **Frontend**: Vite + React 18 + TypeScript + Tailwind 3, con la marca del estudio. Se publica como estático.
- **Servidor**: Node 22 sobre `node:http`, sin framework. Se compila a un solo archivo con esbuild y corre como servicio de systemd.
- **Base**: PostgreSQL 17 (el de la VPS). Migraciones en `db/migraciones/*.sql`, se aplican solas al arrancar.
- **Delante**: Caddy sirve el estático y manda `/api/*` al servidor.
- **Externos**: YouTube (videos «No listado»), Stripe (USD), Mercado Pago (ARS), OpenRouter (IA), Resend (correos).

## Correrlo en esta máquina

```bash
npm install
npm run dev
```

Abre <http://localhost:5180>. No hace falta instalar nada más: `npm run dev` levanta un PostgreSQL 17 embebido
(datos en `.datos-locales/`), el servidor (puerto 3170) y el frontend.

- En «Ingresar» se elige un rol de prueba (alumno o administrador) y se entra sin contraseña.
- Administrador local con contraseña: `admin@cursos.test` / `admin-local-1234`
- Se cargan dos cursos de ejemplo (`[Demo] …`), uno gratuito y uno pago con examen.
- Los correos (verificación, recuperación) no se envían: el enlace sale por la consola del servidor.
- Sin claves de pago aparece el botón **Pago de prueba**, que simula la pasarela.

Para empezar de cero: frenar `npm run dev` y borrar la carpeta `.datos-locales/`.

### Probar con servicios reales

Crear `.env.local` (no se sube al repo) con las claves que se quieran probar; ver `.env.example`.

| Para probar | Variables | Notas |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY=sk_test_…` | Tarjeta de prueba `4242 4242 4242 4242`. Al volver del pago el servidor consulta a Stripe, así que en local funciona sin webhook. |
| Mercado Pago | `MERCADOPAGO_ACCESS_TOKEN=TEST-…` | Usar un comprador de prueba del panel de Mercado Pago. En local no hay vuelta automática (la exige https): tocar «Volver al sitio». |
| IA | `OPENROUTER_API_KEY=…` | Habilita el tutor y los botones «Proponer con IA» del panel. |
| Correos | `RESEND_API_KEY=…` | Con dominio verificado en Resend para `CORREO_REMITENTE`. |

### Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Todo en local con recarga automática |
| `npm test` | Pruebas de lo crítico (cuenta, pago, acceso a videos y archivos, certificado, permisos) sobre una base y un servidor descartables, sin claves reales. Unos 5 s. `npm run deploy:vps` no publica si fallan |
| `npm run test:e2e` | La misma prueba contra el servidor de `npm run dev` (sin las del video) |
| `npm run typecheck` | Chequeo de tipos de frontend y servidor |
| `npm run build` / `build:server` | Compila el estático (`dist/`) y el servidor (`dist-server/`) |
| `npm run deploy:vps` | Publica en la VPS (después de la primera instalación) |
| `npm run clave:openrouter` | Pide la clave de OpenRouter, la comprueba y la carga en la VPS (con `-- --local`, en `.env.local`) |

## Etapa de pruebas

Con `ACCESO_DEMO=1` la pantalla «Ingresar» muestra dos botones, **alumno** y **administrador**, y se entra sin
contraseña a dos cuentas compartidas (`alumno@cursos.demo` y `admin@cursos.demo`). Esas cuentas no pueden cambiar su
contraseña ni sus datos, y el administrador de prueba no puede cambiar roles ni deshabilitar usuarios. `SEMBRAR_DEMO=1`
carga los dos cursos de ejemplo.

**Antes de abrir la plataforma al público hay que poner `ACCESO_DEMO=0`**: mientras esté en 1, cualquiera que conozca
la dirección entra al panel de administración.

## Cómo funciona

**Acceso.** El catálogo, la página de cada curso y la verificación de certificados son públicos. Todo lo demás exige
sesión. Para inscribirse (gratis o pago) además hay que confirmar el email. Los videos, el material y los resúmenes
solo salen del servidor para alumnos con inscripción activa.

**Videos.** Se suben a YouTube con visibilidad **«No listado»** y en el panel se pega el enlace. «Privado» no sirve:
YouTube no deja incrustar videos privados. Límite a tener presente: un alumno inscripto puede copiar el enlace del
video y pasarlo. Si eso se vuelve un problema, el paso siguiente es un servicio con enlaces firmados (Bunny Stream).

**Pagos.** Cada curso pago tiene precio en pesos (Mercado Pago), en dólares (Stripe) o en ambos; el alumno elige.
El pago se acredita por el webhook del proveedor y también cuando el alumno vuelve al sitio; en los dos casos el
servidor le pregunta el estado al proveedor y compara monto y moneda. Un reembolso o contracargo da de baja el acceso.

**Certificados.** Cada curso define si exige examen final (nota mínima y cantidad de preguntas, sorteadas del banco)
o si alcanza con completar las clases. El certificado se emite solo, con un código `MR-XXXXX-XXXXX` y un QR que lleva
a `/verificar/<código>`. Guarda el nombre del alumno y del curso tal como eran al emitirse. Se puede revocar desde el panel.

**IA.** Tutor por curso que responde con el material de las clases (tope diario por alumno, `IA_TUTOR_MAX_DIA`), y en
el panel: resumen de cada clase y preguntas de examen propuestas a partir de las transcripciones. Lo que propone la IA
no se guarda sin revisión. El costo queda registrado en la tabla `ia_uso` y se ve en el tablero.

## Dónde está publicada

<https://cursos.marcorossi.com.ar> (VPS del estudio, servicio `mr-cursos`, puerto 3170). Hoy está en etapa de pruebas, con ingreso por rol.

## Primera instalación en la VPS

Una sola vez, como root. Revisar cada paso antes de correrlo: la VPS aloja otros sistemas.

```bash
# 1. Usuario del servicio y carpetas
useradd --system --no-create-home --shell /usr/sbin/nologin mr-cursos
mkdir -p /var/www/mr-cursos /etc/mr-cursos

# 2. Base de datos (elegir una clave propia)
sudo -u postgres psql -c "create role mr_cursos login password 'CLAVE'"
sudo -u postgres psql -c "create database mr_cursos owner mr_cursos"
sudo -u postgres psql -d mr_cursos -c "create extension if not exists citext; create extension if not exists pgcrypto"

# 3. Claves: copiar .env.example a /etc/mr-cursos/app.env y completarlo
#    (APP_URL con https, DATABASE_URL, ADMIN_EMAIL/ADMIN_PASSWORD, Stripe, Mercado Pago, OpenRouter, Resend)
chown root:mr-cursos /etc/mr-cursos/app.env && chmod 640 /etc/mr-cursos/app.env

# 4. Servicio y Caddy (archivos en deploy/)
cp mr-cursos.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable mr-cursos
cp mr-cursos.caddy /etc/caddy/ && echo 'import /etc/caddy/mr-cursos.caddy' >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

Después, desde la máquina de desarrollo: `npm run deploy:vps`.

Webhooks a configurar en cada proveedor (con el dominio definitivo):

- Stripe → `https://<dominio>/api/webhooks/stripe`, eventos `checkout.session.completed`,
  `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`,
  `charge.refunded`, `charge.dispute.created`. El secreto `whsec_…` va en `STRIPE_WEBHOOK_SECRET`.
- Mercado Pago → `https://<dominio>/api/webhooks/mercadopago`, evento «Pagos». La clave secreta va en `MERCADOPAGO_WEBHOOK_SECRET`.

## Pendiente de definir

- Cuenta de Stripe: Stripe no abre cuentas a titulares de Argentina; hace falta una entidad en un país habilitado.
- Textos legales (términos, privacidad, política de reembolso) antes de cobrar.
- Copias de seguridad de la base `mr_cursos` en la VPS.
