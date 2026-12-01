// Después de compilar el servidor: copia lo que server.mjs lee del disco (logo del certificado y migraciones).
import { cpSync } from 'node:fs';

cpSync('server/recursos', 'dist-server/recursos', { recursive: true });
cpSync('db/migraciones', 'dist-server/migraciones', { recursive: true });
console.log('recursos y migraciones copiados a dist-server/');
