#!/usr/bin/env bash
# Suma la plataforma de cursos a Caddy en la VPS. Se corre como root, después de instalar.sh:
#
#   ssh root@VPS 'bash -s' < deploy/activar-caddy.sh
#
# La VPS aloja otros sitios: antes de tocar nada guarda una copia del Caddyfile, valida la
# configuración completa y, si no valida, deja todo como estaba. Recarga sin cortar conexiones.
set -euo pipefail

ORIGEN=/root/mr-cursos-instalacion
CADDYFILE=/etc/caddy/Caddyfile
BLOQUE=/etc/caddy/mr-cursos.caddy
RESPALDO="$CADDYFILE.respaldo-$(date +%Y%m%d-%H%M)-antes-de-mr-cursos"

cp -p "$CADDYFILE" "$RESPALDO"
[ -f "$BLOQUE" ] && cp -p "$BLOQUE" "$BLOQUE.respaldo-$(date +%Y%m%d-%H%M)"
install -m 644 "$ORIGEN/mr-cursos.caddy" "$BLOQUE"

if ! grep -qF "import $BLOQUE" "$CADDYFILE"; then
  printf '\n# --- Plataforma de cursos del Estudio Marco Rossi (repo mr-cursos) ---\nimport %s\n' "$BLOQUE" >> "$CADDYFILE"
fi

if caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/mr-cursos-caddy.log 2>&1; then
  systemctl reload caddy
  echo "✓ Caddy recargado. Copia previa: $RESPALDO"
else
  echo "✗ La configuración no valida: se restaura la anterior." >&2
  tail -5 /tmp/mr-cursos-caddy.log >&2
  cp -p "$RESPALDO" "$CADDYFILE"
  rm -f "$BLOQUE"
  exit 1
fi
