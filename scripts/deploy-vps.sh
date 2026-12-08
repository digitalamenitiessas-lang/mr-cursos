#!/usr/bin/env bash
# Publica la plataforma en la VPS.
#
#   npm run deploy:vps
#
# Requisitos: acceso SSH con clave (DEPLOY_HOST, por defecto root@2.25.185.242) y la
# instalación inicial ya hecha (ver «Primera instalación en la VPS» en el README).
#
# Hace: chequeo de tipos, pruebas (npm test: si alguna falla, no se publica nada), build del estático y del servidor, copia a /var/www/mr-cursos,
# reinicia el servicio y prueba /api/health. Las migraciones de la base corren solas al
# arrancar. No toca claves, Caddy ni la unidad de systemd.
# Usa tar por SSH en vez de rsync para que funcione igual desde Windows (Git Bash).
set -euo pipefail
# Sin esto, el tar de macOS agrega archivos «._*» que el servidor toma como migraciones y no arranca.
export COPYFILE_DISABLE=1

HOST="${DEPLOY_HOST:-root@2.25.185.242}"
DEST=/var/www/mr-cursos
cd "$(dirname "$0")/.."

echo "› tipos"
npm run typecheck

echo "› pruebas"
npm test

echo "› build"
npm run build
npm run build:server

echo "› subiendo a $HOST"
ssh "$HOST" "mkdir -p $DEST/static.nuevo $DEST/server.nuevo"
tar -C dist -cf - . | ssh "$HOST" "tar -C $DEST/static.nuevo -xf -"
tar -C dist-server -cf - . | ssh "$HOST" "tar -C $DEST/server.nuevo -xf -"

echo "› reemplazando y reiniciando"
# El cambio de carpetas es casi instantáneo: no queda el sitio a medio copiar.
ssh "$HOST" "set -e; cd $DEST \
  && rm -rf static.viejo server.viejo \
  && (test ! -d static || mv static static.viejo) && mv static.nuevo static \
  && (test ! -d server || mv server server.viejo) && mv server.nuevo server \
  && chown -R root:mr-cursos $DEST && chmod -R u=rwX,g=rX,o=rX $DEST \
  && systemctl restart mr-cursos && sleep 2 \
  && curl -fsS http://127.0.0.1:3170/api/health && echo \
  && rm -rf static.viejo server.viejo"

echo "✓ publicado"
