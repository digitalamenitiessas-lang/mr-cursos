#!/usr/bin/env bash
# Configura el remoto «r2-cursos» de rclone para el respaldo (una sola vez). Pide las claves sin mostrarlas.
# Uso: sudo configurar-r2-cursos
set -euo pipefail
read -rp "ID de la cuenta de Cloudflare (32 caracteres): " CUENTA
read -rp "Access Key ID del token de R2: " ACCESO
read -rsp "Secret Access Key del token de R2 (no se muestra): " SECRETO; echo
rclone config create r2-cursos s3 provider Cloudflare access_key_id "$ACCESO" secret_access_key "$SECRETO" \
  endpoint "https://$CUENTA.r2.cloudflarestorage.com" acl private no_check_bucket true >/dev/null
unset SECRETO
if rclone lsd "r2-cursos:${R2_BUCKET:-mr-cursos-respaldo}" >/dev/null 2>&1; then
  echo "Listo: el remoto r2-cursos entra al bucket. Probá el respaldo con: systemctl start respaldar-mr-cursos"
else
  echo "El remoto quedó creado pero no pudo entrar al bucket. Revisá el ID de cuenta, las claves y el nombre del bucket."
fi
