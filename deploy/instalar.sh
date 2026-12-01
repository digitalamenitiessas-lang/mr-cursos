#!/usr/bin/env bash
# Primera instalación de la plataforma de cursos en la VPS. Se corre una sola vez, como root:
#
#   scp deploy/mr-cursos.service deploy/mr-cursos.caddy root@VPS:/root/mr-cursos-instalacion/
#   ssh root@VPS 'bash -s' < deploy/instalar.sh
#
# Se puede volver a correr sin riesgo: lo que ya existe no se pisa (usuario, base, claves).
# No publica el código (eso lo hace `npm run deploy:vps`) ni toca Caddy (ver deploy/activar-caddy.sh).
set -euo pipefail

ORIGEN=/root/mr-cursos-instalacion
ENV=/etc/mr-cursos/app.env
APP_URL="${APP_URL:-https://cursos.2-25-185-242.sslip.io}"

echo "› usuario y carpetas"
id mr-cursos >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin mr-cursos
mkdir -p /var/www/mr-cursos/static /var/www/mr-cursos/server /etc/mr-cursos
chown -R root:mr-cursos /var/www/mr-cursos /etc/mr-cursos
chmod 750 /etc/mr-cursos

echo "› base de datos"
if [ ! -f "$ENV" ]; then
  CLAVE_DB=$(openssl rand -hex 24)
  CLAVE_ADMIN=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)
  if sudo -u postgres psql -Atc "select 1 from pg_roles where rolname = 'mr_cursos'" | grep -q 1; then
    sudo -u postgres psql -qc "alter role mr_cursos with login password '$CLAVE_DB'"
  else
    sudo -u postgres psql -qc "create role mr_cursos login password '$CLAVE_DB'"
  fi
  sudo -u postgres psql -Atc "select 1 from pg_database where datname = 'mr_cursos'" | grep -q 1 \
    || sudo -u postgres psql -qc "create database mr_cursos owner mr_cursos"
  # Las extensiones las crea el superusuario: el rol de la aplicación no tiene ese permiso.
  sudo -u postgres psql -q -d mr_cursos -c "create extension if not exists citext; create extension if not exists pgcrypto"

  echo "› claves en $ENV"
  umask 027
  cat > "$ENV" <<EOF
# Plataforma de cursos — configuración de la VPS. No copiar a ningún repositorio.
APP_URL=$APP_URL
DATABASE_URL=postgres://mr_cursos:$CLAVE_DB@127.0.0.1:5432/mr_cursos

# Administrador con contraseña (el definitivo). Se crea al primer arranque.
ADMIN_EMAIL=admin@marcorossi.com.ar
ADMIN_PASSWORD=$CLAVE_ADMIN

# Etapa de pruebas: ingreso eligiendo rol, sin contraseña, y cursos de ejemplo.
# Poner ACCESO_DEMO=0 antes de abrir la plataforma al público.
ACCESO_DEMO=1
SEMBRAR_DEMO=1

# Se cargan cuando estén las cuentas (OpenRouter: npm run clave:openrouter)
OPENROUTER_API_KEY=
OPENROUTER_MODEL_TUTOR=anthropic/claude-haiku-4.5
OPENROUTER_MODEL_EDITOR=anthropic/claude-sonnet-4.5
IA_TUTOR_MAX_DIA=30
RESEND_API_KEY=
CORREO_REMITENTE=Cursos Marco Rossi <cursos@marcorossi.com.ar>
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
MERCADOPAGO_ACCESS_TOKEN=
MERCADOPAGO_WEBHOOK_SECRET=
EOF
  chown root:mr-cursos "$ENV"
  chmod 640 "$ENV"
else
  echo "  $ENV ya existe: no se toca"
fi

echo "› servicio"
install -m 644 "$ORIGEN/mr-cursos.service" /etc/systemd/system/mr-cursos.service
systemctl daemon-reload
systemctl enable mr-cursos >/dev/null 2>&1

echo "✓ instalación lista. Falta publicar el código (npm run deploy:vps) y activar Caddy."
