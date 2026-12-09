// Sello en Bitcoin con OpenTimestamps (opentimestamps.org). Es el mismo motor que usa «Sellá tu prueba» en
// marcorossi.com.ar (server/ots.ts de ese proyecto); si se corrige algo acá, corregirlo también allá.
//
// OpenTimestamps ancla la huella en la cadena de bloques de Bitcoin: no depende de ninguna empresa, es gratis y no vence. Se pide a varios
// calendarios públicos a la vez; cada uno junta muchas huellas, las resume en una sola y la escribe en un bloque
// de Bitcoin. El comprobante (.ots) nace «pendiente» y queda completo cuando el bloque se confirma (unas horas):
// entonces dice en qué bloque quedó, y cualquiera lo verifica con el programa oficial (`ots verify archivo.ots`)
// o en opentimestamps.org, sin depender del estudio.
//
// Solo viaja la huella SHA-256, y ni siquiera esa: a cada calendario se le manda la SHA-256 de la huella más
// 16 bytes al azar, como hace el cliente oficial.
//
// Formato: el del cliente oficial (python-opentimestamps), «DetachedTimestampFile»: encabezado, versión 1,
// operación SHA-256, la huella y el árbol de operaciones hasta cada atestación.

import { createHash, randomBytes } from 'node:crypto';

const CALENDARIOS = [
  'https://a.pool.opentimestamps.org',
  'https://b.pool.opentimestamps.org',
  'https://a.pool.eternitywall.com',
  'https://ots.btc.catallaxy.com',
];
const EXPLORADORES = ['https://blockstream.info/api', 'https://mempool.space/api'];
const TIMEOUT_MS = 8_000;

const MAGIA = Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294', 'hex');
const PENDIENTE = Buffer.from('83dfe30d2ef90c8e', 'hex');
const BITCOIN = Buffer.from('0588960d73d71901', 'hex');

const OP = { sha1: 0x02, ripemd160: 0x03, sha256: 0x08, keccak256: 0x67, append: 0xf0, prepend: 0xf1, reverse: 0xf2, hexlify: 0xf3 };
const BINARIAS = new Set([OP.append, OP.prepend]);
const UNARIAS = new Set([OP.sha1, OP.ripemd160, OP.sha256, OP.keccak256, OP.reverse, OP.hexlify]);

type Atestacion = { tag: Buffer; datos: Buffer };
interface Operacion {
  tag: number;
  arg?: Buffer;
  hijo: Nodo;
}
interface Nodo {
  atestaciones: Atestacion[];
  ops: Operacion[];
}

export interface EstadoOts {
  /** Comprobante en base64 (actualizado, si se pudo completar). */
  ots: string;
  /** Calendarios que todavía no lo escribieron en Bitcoin. */
  pendientes: string[];
  /** Si ya quedó en Bitcoin y se comprobó contra el bloque. */
  bitcoin: { bloque: number; hora: string; verificado: boolean } | null;
}

// --- Lectura y escritura ----------------------------------------------------------------------------------

class Lector {
  pos = 0;
  constructor(private b: Buffer) {}
  byte(): number {
    if (this.pos >= this.b.length) throw new Error('comprobante cortado');
    return this.b[this.pos++]!;
  }
  bytes(n: number): Buffer {
    if (this.pos + n > this.b.length) throw new Error('comprobante cortado');
    const r = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return r;
  }
  varuint(): number {
    let valor = 0;
    let corrimiento = 0;
    for (;;) {
      const b = this.byte();
      valor += (b & 0x7f) * 2 ** corrimiento;
      if (!(b & 0x80)) return valor;
      corrimiento += 7;
      if (corrimiento > 49) throw new Error('número demasiado grande');
    }
  }
  varbytes(max = 8192): Buffer {
    const n = this.varuint();
    if (n > max) throw new Error('dato demasiado largo');
    return this.bytes(n);
  }
  fin = () => this.pos === this.b.length;
}

function varuint(n: number): Buffer {
  const salida: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n) b |= 0x80;
    salida.push(b);
  } while (n);
  return Buffer.from(salida);
}
const varbytes = (b: Buffer) => Buffer.concat([varuint(b.length), b]);

function aplicar(tag: number, arg: Buffer | undefined, msg: Buffer): Buffer {
  switch (tag) {
    case OP.append:
      return Buffer.concat([msg, arg!]);
    case OP.prepend:
      return Buffer.concat([arg!, msg]);
    case OP.sha256:
      return createHash('sha256').update(msg).digest();
    case OP.sha1:
      return createHash('sha1').update(msg).digest();
    case OP.ripemd160:
      return createHash('ripemd160').update(msg).digest();
    // keccak256 solo aparece en comprobantes de Ethereum, que estos calendarios no usan: cae en «desconocida».
    case OP.reverse:
      return Buffer.from(msg).reverse();
    case OP.hexlify:
      return Buffer.from(msg.toString('hex'), 'ascii');
    default:
      throw new Error(`operación desconocida ${tag}`);
  }
}

function leerNodo(l: Lector, msg: Buffer, profundidad = 0): Nodo {
  if (profundidad > 256) throw new Error('comprobante demasiado profundo');
  const nodo: Nodo = { atestaciones: [], ops: [] };
  const item = (tag: number) => {
    if (tag === 0x00) {
      nodo.atestaciones.push({ tag: Buffer.from(l.bytes(8)), datos: Buffer.from(l.varbytes()) });
      return;
    }
    if (!BINARIAS.has(tag) && !UNARIAS.has(tag)) throw new Error(`operación desconocida ${tag}`);
    const arg = BINARIAS.has(tag) ? Buffer.from(l.varbytes(4096)) : undefined;
    const resultado = aplicar(tag, arg, msg);
    if (resultado.length > 4096) throw new Error('mensaje demasiado largo');
    nodo.ops.push({ tag, arg, hijo: leerNodo(l, resultado, profundidad + 1) });
  };
  let tag = l.byte();
  while (tag === 0xff) {
    item(l.byte());
    tag = l.byte();
  }
  item(tag);
  return nodo;
}

const comparar = (a: Buffer, b: Buffer) => Buffer.compare(a, b);

function escribirNodo(nodo: Nodo): Buffer {
  const atts = [...nodo.atestaciones].sort((a, b) => comparar(a.tag, b.tag) || comparar(a.datos, b.datos));
  const ops = [...nodo.ops].sort((a, b) => a.tag - b.tag || comparar(a.arg ?? Buffer.alloc(0), b.arg ?? Buffer.alloc(0)));
  const items: Buffer[] = [
    ...atts.map((a) => Buffer.concat([Buffer.from([0x00]), a.tag, varbytes(a.datos)])),
    ...ops.map((o) => Buffer.concat([Buffer.from([o.tag]), o.arg ? varbytes(o.arg) : Buffer.alloc(0), escribirNodo(o.hijo)])),
  ];
  if (!items.length) throw new Error('nodo vacío');
  return Buffer.concat(items.map((b, i) => (i < items.length - 1 ? Buffer.concat([Buffer.from([0xff]), b]) : b)));
}

function leerArchivo(b: Buffer): { huella: Buffer; raiz: Nodo } {
  const l = new Lector(b);
  if (!l.bytes(MAGIA.length).equals(MAGIA)) throw new Error('no es un comprobante OpenTimestamps');
  if (l.varuint() !== 1) throw new Error('versión desconocida');
  if (l.byte() !== OP.sha256) throw new Error('el comprobante no es de una huella SHA-256');
  const huella = Buffer.from(l.bytes(32));
  const raiz = leerNodo(l, huella);
  if (!l.fin()) throw new Error('sobran datos al final');
  return { huella, raiz };
}

const escribirArchivo = (huella: Buffer, raiz: Nodo) =>
  Buffer.concat([MAGIA, varuint(1), Buffer.from([OP.sha256]), huella, escribirNodo(raiz)]);

// --- Calendarios -----------------------------------------------------------------------------------------

async function pedir(url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      headers: { Accept: 'application/vnd.opentimestamps.v1', 'User-Agent': 'marcorossi.com.ar (certificados)', ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(reloj);
  }
}

/** Pide el sello a los calendarios. Devuelve el .ots en base64, o null si ninguno respondió. */
export async function sellarBitcoin(huellaHex: string): Promise<{ ots: string | null; calendarios: string[] }> {
  const huella = Buffer.from(huellaHex, 'hex');
  const resultados = await Promise.allSettled(
    CALENDARIOS.map(async (calendario) => {
      const nonce = randomBytes(16);
      const msg = createHash('sha256').update(Buffer.concat([huella, nonce])).digest();
      const r = await pedir(`${calendario}/digest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new Uint8Array(msg),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const cuerpo = Buffer.from(await r.arrayBuffer());
      if (cuerpo.length > 10_000) throw new Error('respuesta demasiado larga');
      const l = new Lector(cuerpo);
      const hijo = leerNodo(l, msg);
      if (!l.fin()) throw new Error('respuesta inválida');
      return { calendario, op: { tag: OP.append, arg: nonce, hijo: { atestaciones: [], ops: [{ tag: OP.sha256, hijo }] } } as Operacion };
    }),
  );
  const ok = resultados.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!ok.length) return { ots: null, calendarios: [] };
  const raiz: Nodo = { atestaciones: [], ops: ok.map((x) => x.op) };
  return { ots: escribirArchivo(huella, raiz).toString('base64'), calendarios: ok.map((x) => x.calendario) };
}

/** Recorre el árbol con el mensaje de cada nodo. */
function recorrer(nodo: Nodo, msg: Buffer, fn: (nodo: Nodo, msg: Buffer) => void) {
  fn(nodo, msg);
  for (const o of nodo.ops) recorrer(o.hijo, aplicar(o.tag, o.arg, msg), fn);
}

const uriDe = (a: Atestacion) => {
  try {
    return new Lector(a.datos).varbytes(1000).toString('utf8');
  } catch {
    return '';
  }
};
const alturaDe = (a: Atestacion) => new Lector(a.datos).varuint();

/** Pide a cada calendario pendiente la parte que ya escribió en Bitcoin. */
async function completar(raiz: Nodo, huella: Buffer): Promise<boolean> {
  const tareas: Promise<boolean>[] = [];
  recorrer(raiz, huella, (nodo, msg) => {
    for (const a of [...nodo.atestaciones]) {
      if (!a.tag.equals(PENDIENTE)) continue;
      const uri = uriDe(a);
      // Solo calendarios conocidos: el comprobante podría venir de afuera (/verificar).
      if (!CALENDARIOS.some((c) => uri === c || uri.startsWith(`${c}/`)) && !/^https:\/\/[a-z0-9.-]+\.(opentimestamps\.org|eternitywall\.com|catallaxy\.com)$/.test(uri)) continue;
      tareas.push(
        (async () => {
          try {
            const r = await pedir(`${uri}/timestamp/${msg.toString('hex')}`);
            if (r.status !== 200) return false;
            const cuerpo = Buffer.from(await r.arrayBuffer());
            if (cuerpo.length > 20_000) return false;
            const l = new Lector(cuerpo);
            const nuevo = leerNodo(l, msg);
            if (!l.fin()) return false;
            nodo.atestaciones = nodo.atestaciones.filter((x) => x !== a).concat(nuevo.atestaciones);
            nodo.ops.push(...nuevo.ops);
            return true;
          } catch {
            return false;
          }
        })(),
      );
    }
  });
  return (await Promise.all(tareas)).some(Boolean);
}

/** Comprueba en dos exploradores públicos que el bloque tenga esa raíz de Merkle. */
async function bloque(altura: number, raizMerkle: Buffer): Promise<{ hora: string; verificado: boolean } | null> {
  const esperada = Buffer.from(raizMerkle).reverse().toString('hex');
  for (const api of EXPLORADORES) {
    try {
      const h = await pedir(`${api}/block-height/${altura}`);
      if (!h.ok) continue;
      const hash = (await h.text()).trim();
      if (!/^[0-9a-f]{64}$/.test(hash)) continue;
      const b = await pedir(`${api}/block/${hash}`);
      if (!b.ok) continue;
      const d = (await b.json()) as { merkle_root?: string; timestamp?: number };
      if (typeof d.timestamp !== 'number') continue;
      return { hora: new Date(d.timestamp * 1000).toISOString(), verificado: d.merkle_root === esperada };
    } catch {
      /* el otro explorador */
    }
  }
  return null;
}

/**
 * Lee un .ots (base64), lo completa con los calendarios si estaba pendiente y comprueba el bloque de Bitcoin.
 * Si `huellaHex` viene, exige que el comprobante sea de esa huella.
 */
export async function revisarOts(otsBase64: string, huellaHex?: string): Promise<EstadoOts> {
  const { huella, raiz } = leerArchivo(Buffer.from(otsBase64, 'base64'));
  if (huellaHex && huella.toString('hex') !== huellaHex.toLowerCase()) throw new Error('el comprobante es de otra huella');

  const estado = () => {
    const pendientes: string[] = [];
    const bitcoin: { altura: number; msg: Buffer }[] = [];
    recorrer(raiz, huella, (nodo, msg) => {
      for (const a of nodo.atestaciones) {
        if (a.tag.equals(PENDIENTE)) pendientes.push(uriDe(a));
        else if (a.tag.equals(BITCOIN)) bitcoin.push({ altura: alturaDe(a), msg });
      }
    });
    return { pendientes, bitcoin: bitcoin.sort((a, b) => a.altura - b.altura) };
  };

  let e = estado();
  let ots = otsBase64;
  if (!e.bitcoin.length && e.pendientes.length && (await completar(raiz, huella))) {
    ots = escribirArchivo(huella, raiz).toString('base64');
    e = estado();
  }
  let bitcoin: EstadoOts['bitcoin'] = null;
  const primero = e.bitcoin[0];
  if (primero) {
    const b = await bloque(primero.altura, primero.msg);
    bitcoin = { bloque: primero.altura, hora: b?.hora ?? '', verificado: Boolean(b?.verificado) };
  }
  return { ots, pendientes: e.pendientes, bitcoin };
}

export const esOts = (v: unknown): v is string => typeof v === 'string' && v.length > 40 && v.length <= 20_000 && /^[A-Za-z0-9+/=]+$/.test(v);
