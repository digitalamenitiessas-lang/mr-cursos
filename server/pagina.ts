// HTML de /cursos/<slug> con los metadatos de ese curso (título, descripción, imagen, og:url y canonical).
// WhatsApp, Instagram, Facebook y LinkedIn no ejecutan JavaScript: leen lo que trae el HTML.
// Caddy manda /cursos/* acá (rewrite a /api/pagina/cursos/<slug>); si algo falla, sale el index.html tal cual.

import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ruta, type Ctx } from './http';
import { q1 } from './db';
import { config } from './config';
import { PRECIO_ARS, PRECIO_LISTA, DESCUENTO_HASTA } from './precios';

const CANDIDATOS = [
  // Publicado: /var/www/mr-cursos/server/server.mjs → /var/www/mr-cursos/static/index.html
  new URL('../static/index.html', import.meta.url).pathname,
  resolve(process.cwd(), 'dist/index.html'),
];

let cache: { ruta: string; mtime: number; html: string } | null = null;

async function indexHtml(): Promise<string> {
  for (const ruta of CANDIDATOS) {
    try {
      const s = await stat(ruta);
      if (cache && cache.ruta === ruta && cache.mtime === s.mtimeMs) return cache.html;
      const html = await readFile(ruta, 'utf8');
      cache = { ruta, mtime: s.mtimeMs, html };
      return html;
    } catch { /* probar el siguiente */ }
  }
  throw new Error('No encontré index.html');
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const absoluta = (u: string) => (/^https?:\/\//.test(u) ? u : `${config.appUrl}${u.startsWith('/') ? '' : '/'}${u}`);

/** Reemplaza (o agrega) una etiqueta <meta> por su atributo y valor. */
function meta(html: string, attr: 'name' | 'property', clave: string, valor: string): string {
  const etiqueta = `<meta ${attr}="${clave}" content="${esc(valor)}" />`;
  const re = new RegExp(`<meta ${attr}="${clave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
  return re.test(html) ? html.replace(re, etiqueta) : html.replace('</head>', `    ${etiqueta}\n  </head>`);
}

export function conMetadatos(html: string, d: { url: string; titulo: string; descripcion: string; imagen: string | null }): string {
  let h = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(d.titulo)} — Cursos Marco Rossi</title>`);
  h = meta(h, 'name', 'description', d.descripcion);
  h = meta(h, 'property', 'og:title', d.titulo);
  h = meta(h, 'property', 'og:description', d.descripcion);
  h = meta(h, 'property', 'og:url', d.url);
  if (d.imagen) {
    h = meta(h, 'property', 'og:image', d.imagen);
    // Las medidas del index.html son de compartir.jpg: con otra imagen no valen.
    h = h.replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, '');
    h = meta(h, 'property', 'og:image:alt', d.titulo);
  }
  h = h.replace(/\s*<link rel="canonical"[^>]*>/, '');
  return h.replace('</head>', `    <link rel="canonical" href="${esc(d.url)}" />\n  </head>`);
}

ruta('GET', '/api/pagina/cursos/:slug', {}, async (c: Ctx) => {
  const html = await indexHtml();
  let salida = html;
  try {
    const cu = await q1(
      `select slug, titulo, descripcion_corta, portada_url, fechas_texto, modalidad, es_gratis,
              ${PRECIO_ARS('cursos')} as precio, ${PRECIO_LISTA('cursos')} as lista, ${DESCUENTO_HASTA('cursos')} as hasta
         from cursos where slug = $1 and estado in ('publicado', 'proximamente')`,
      [c.params.slug],
    );
    if (cu) {
      const cuando = cu.modalidad === 'en_vivo' && cu.fechas_texto ? `En vivo por Zoom: ${cu.fechas_texto}. Cada encuentro queda grabado. ` : '';
      // El descuento solo mientras está vigente (el HTML se arma en cada pedido).
      const oferta = !cu.es_gratis && cu.hasta && cu.lista > cu.precio
        ? ` ${Math.round((1 - cu.precio / cu.lista) * 100)}% off hasta el ${new Date(new Date(cu.hasta).getTime() - 1).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' })}.`
        : '';
      salida = conMetadatos(html, {
        url: `${config.appUrl}/cursos/${cu.slug}`,
        titulo: cu.titulo,
        descripcion: `${cuando}${cu.descripcion_corta}${oferta}`.trim(),
        imagen: cu.portada_url ? absoluta(cu.portada_url) : null,
      });
    }
  } catch (e) {
    console.error('pagina de curso:', e);
  }
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', 'text/html; charset=utf-8');
  c.res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  c.res.end(salida);
});
