#!/usr/bin/env bash
# Respaldo diario de la plataforma de cursos (/usr/local/bin/respaldar-mr-cursos, timer respaldar-mr-cursos).
#
#   1. La base (pg_dump comprimido) en /var/backups/mr-cursos, 14 días para atrás.
#   2. Si existe el remoto de rclone «r2-cursos» (Cloudflare R2, fuera de la VPS), copia ahí la base del día y
#      sincroniza los videos y archivos de las clases. Lo borrado en la plataforma se conserva 30 días en
#      «borrados/» antes de irse del todo, por si fue un error.
#
# Sin el remoto, queda solo la copia local (sirve para un borrado por error, no para que se muera el disco).
# El remoto se configura una vez con /usr/local/bin/configurar-r2-cursos (pide las claves sin mostrarlas).
set -euo pipefail

DESTINO=/var/backups/mr-cursos
ARCHIVOS=/var/lib/mr-cursos/archivos
REMOTO=r2-cursos
BUCKET=${R2_BUCKET:-mr-cursos-respaldo}
HOY=$(date -u +%F)

mkdir -p "$DESTINO"
chmod 700 "$DESTINO"
export "$(grep '^DATABASE_URL=' /etc/mr-cursos/app.env)"
pg_dump --no-owner --format=custom "$DATABASE_URL" > "$DESTINO/base-$HOY.dump.tmp"
mv "$DESTINO/base-$HOY.dump.tmp" "$DESTINO/base-$HOY.dump"
find "$DESTINO" -name 'base-*.dump' -mtime +14 -delete
echo "base: $(du -h "$DESTINO/base-$HOY.dump" | cut -f1)"

USO=/var/lib/mr-cursos/uso-r2.json
anotar_uso() { # lo lee la pantalla «Costos» del panel
  printf '%s\n' "$1" > "$USO.tmp" && chown mr-cursos:mr-cursos "$USO.tmp" && mv "$USO.tmp" "$USO"
}

if ! rclone listremotes 2>/dev/null | grep -qx "$REMOTO:"; then
  echo "AVISO: sin el remoto $REMOTO, el respaldo queda solo en este disco."
  anotar_uso "{\"configurado\":false,\"fecha\":\"$(date -u +%FT%TZ)\"}"
  exit 0
fi

rclone copy "$DESTINO/base-$HOY.dump" "$REMOTO:$BUCKET/base/" --s3-no-check-bucket
rclone delete "$REMOTO:$BUCKET/base/" --min-age 60d --s3-no-check-bucket || true
# Videos terminados, miniaturas, subtítulos y adjuntos; no las subidas a medias ni los temporales.
rclone sync "$ARCHIVOS" "$REMOTO:$BUCKET/archivos/" \
  --exclude '*.parte' --exclude '*.tmp.mp4' --exclude '*.audio/**' \
  --backup-dir "$REMOTO:$BUCKET/borrados/$HOY" --s3-no-check-bucket --transfers 2 --stats-one-line -v 2>&1 | tail -3
rclone purge "$REMOTO:$BUCKET/borrados/$(date -u -d '31 days ago' +%F)" --s3-no-check-bucket 2>/dev/null || true
echo "copia afuera: listo"
TAM=$(rclone size "$REMOTO:$BUCKET" --json --s3-no-check-bucket 2>/dev/null || echo '{}')
anotar_uso "{\"configurado\":true,\"fecha\":\"$(date -u +%FT%TZ)\",\"tamano\":$TAM}"
echo "R2: $TAM"
