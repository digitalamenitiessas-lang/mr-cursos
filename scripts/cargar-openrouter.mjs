// Carga la clave de OpenRouter (tutor con IA, resúmenes y preguntas de examen).
//
//   npm run clave:openrouter            → en la VPS (la guarda en /etc/mr-cursos/app.env y reinicia el servicio)
//   npm run clave:openrouter -- --local → en esta máquina (la guarda en .env.local; reiniciar npm run dev)
//
// La clave se pide por teclado sin mostrarla y viaja a la VPS por la conexión SSH (por la entrada
// estándar, no como argumento): no queda en el historial de comandos ni en la lista de procesos.
// Otro servidor: DEPLOY_HOST=usuario@servidor npm run clave:openrouter

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const local = process.argv.includes('--local');
const HOST = process.env.DEPLOY_HOST || 'root@2.25.185.242';
const VARIABLE = 'OPENROUTER_API_KEY';

/** Lee una línea del teclado sin mostrar lo que se escribe. */
function pedirOculto(pregunta) {
  return new Promise((resolver, rechazar) => {
    const entrada = process.stdin;
    process.stdout.write(pregunta);
    if (!entrada.isTTY) {
      // Sin terminal (por ejemplo, la clave llega por una tubería): se lee tal cual.
      let todo = '';
      entrada.setEncoding('utf8');
      entrada.on('data', (d) => { todo += d; });
      entrada.on('end', () => resolver(todo.trim()));
      return;
    }
    let valor = '';
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    const alTeclear = (trozo) => {
      for (const c of trozo) {
        if (c === '\r' || c === '\n') {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.off('data', alTeclear);
          process.stdout.write('\n');
          return resolver(valor.trim());
        }
        if (c === '\u0003') { entrada.setRawMode(false); process.stdout.write('\n'); return rechazar(new Error('Cancelado.')); }
        if (c === '\u007f' || c === '\b') valor = valor.slice(0, -1);
        else if (c >= ' ') valor += c;
      }
    };
    entrada.on('data', alTeclear);
  });
}

function ejecutar(comando, args, entradaTexto) {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(comando, args, { stdio: ['pipe', 'inherit', 'inherit'] });
    hijo.on('error', rechazar);
    hijo.on('exit', (codigo) => (codigo === 0 ? resolver() : rechazar(new Error(`${comando} terminó con código ${codigo}`))));
    hijo.stdin.end(entradaTexto);
  });
}

try {
  console.log(`Clave de OpenRouter → ${local ? '.env.local de esta máquina' : `VPS (${HOST})`}`);
  console.log('Se crea en https://openrouter.ai/keys y empieza con «sk-or-».');
  const clave = await pedirOculto('Pegá la clave y apretá Enter (no se muestra): ');

  if (!/^sk-or-[A-Za-z0-9_-]{20,}$/.test(clave)) {
    throw new Error('Eso no parece una clave de OpenRouter (tiene que empezar con «sk-or-» y no llevar espacios). No se cambió nada.');
  }

  // Antes de guardarla se comprueba contra OpenRouter: una clave mal copiada se detecta acá.
  const r = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${clave}` } }).catch(() => null);
  if (!r) throw new Error('No pude conectarme con OpenRouter para comprobar la clave. No se cambió nada.');
  if (r.status === 401) throw new Error('OpenRouter rechazó la clave (401). Revisá que esté completa. No se cambió nada.');
  if (!r.ok) throw new Error(`OpenRouter respondió ${r.status} al comprobar la clave. No se cambió nada.`);
  const info = (await r.json()).data ?? {};
  console.log(`✓ Clave válida${info.label ? ` (${info.label})` : ''}${info.limit != null ? ` · tope US$ ${info.limit}` : ' · sin tope de gasto configurado'}`);

  if (local) {
    const archivo = path.join(raiz, '.env.local');
    const lineas = existsSync(archivo) ? readFileSync(archivo, 'utf8').split(/\r?\n/).filter((l) => !l.startsWith(`${VARIABLE}=`)) : [];
    while (lineas.length && lineas.at(-1) === '') lineas.pop();
    writeFileSync(archivo, [...lineas, `${VARIABLE}=${clave}`, ''].join('\n'));
    console.log('✓ Guardada en .env.local. Reiniciá «npm run dev» para que la tome.');
  } else {
    // El guion remoto lee la clave de su entrada estándar, reemplaza la línea y reinicia el servicio.
    const remoto = `set -eu
ARCHIVO=/etc/mr-cursos/app.env
test -f "$ARCHIVO" || { echo "No existe $ARCHIVO: primero hay que instalar la plataforma en la VPS." >&2; exit 1; }
IFS= read -r CLAVE
TMP=$(mktemp "$ARCHIVO.XXXXXX")
grep -v '^${VARIABLE}=' "$ARCHIVO" > "$TMP" || true
printf '%s=%s\\n' '${VARIABLE}' "$CLAVE" >> "$TMP"
chown root:mr-cursos "$TMP" && chmod 640 "$TMP" && mv "$TMP" "$ARCHIVO"
systemctl restart mr-cursos
sleep 2
curl -fsS http://127.0.0.1:3170/api/health >/dev/null && echo "✓ Guardada en la VPS y servicio reiniciado."`;
    await ejecutar('ssh', ['-o', 'BatchMode=yes', HOST, remoto], `${clave}\n`);
    console.log('  El tutor y los botones «Proponer con IA» ya están habilitados.');
  }
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
