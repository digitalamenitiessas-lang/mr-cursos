// Nube de palabras de las respuestas de una consigna, para proyectar. Si las respuestas son cortas (una a
// cuatro palabras) cada respuesta cuenta entera; si son largas, se cuentan las palabras sin las vacías.

import { useMemo } from 'react';

const VACIAS = new Set(('a al algo algún alguna algunas alguno algunos ante antes aquí así aun aún cada como con contra cual cuál cuando de del desde donde dos e el él ella ellas ellos en entre era es esa esas ese eso esos esta está están estas este esto estos fue ha hay hace hacer la las le les lo los más me mi mis mucho muy nada ni no nos o otra otro para pero poco por porque que qué se sea según ser si sí sin sobre su sus también tan te tener tengo ti todo todos tu tus un una unas uno unos usar uso y ya yo').split(' '));

const normalizar = (t: string) => t.toLowerCase().replace(/[«»"“”.,;:!¡?¿()]/g, ' ').replace(/\s+/g, ' ').trim();

export interface Termino { texto: string; n: number }

export function terminos(respuestas: string[], max = 40): Termino[] {
  const limpias = respuestas.map(normalizar).filter(Boolean);
  if (!limpias.length) return [];
  const cortas = limpias.filter((r) => r.split(' ').length <= 4).length >= limpias.length * 0.6;
  const cuenta = new Map<string, number>();
  for (const r of limpias) {
    const partes = cortas ? [r] : r.split(' ').filter((w) => w.length > 2 && !VACIAS.has(w));
    for (const p of new Set(partes)) cuenta.set(p, (cuenta.get(p) ?? 0) + 1);
  }
  return [...cuenta.entries()].map(([texto, n]) => ({ texto, n })).sort((a, b) => b.n - a.n || a.texto.localeCompare(b.texto)).slice(0, max);
}

// Colores del estudio: azules del logo, sin naranja ni dorado.
const TONOS = ['#01101E', '#333d5c', '#567f91', '#4c93b5', '#66b0cc'];

export function Nube({ respuestas }: { respuestas: string[] }) {
  const lista = useMemo(() => terminos(respuestas), [respuestas]);
  if (!lista.length) return <p className="text-xl text-black/50">Todavía no respondió nadie.</p>;
  const max = lista[0].n;
  // La más repetida al centro, las demás alternando a los costados.
  const orden: Termino[] = [];
  lista.forEach((t, i) => (i % 2 ? orden.push(t) : orden.unshift(t)));
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-3 py-6">
      {orden.map((t) => {
        const peso = max === 1 ? 0.5 : (t.n - 1) / (max - 1);
        const tamano = 1.1 + peso * 3.4;
        const tono = TONOS[Math.min(TONOS.length - 1, Math.floor((1 - peso) * TONOS.length))];
        return (
          <span key={t.texto} title={`${t.n}`} className="animate-scale-in font-black leading-none transition-all duration-700"
            style={{ fontSize: `${tamano}rem`, color: tono, opacity: 0.55 + peso * 0.45 }}>
            {t.texto}
          </span>
        );
      })}
    </div>
  );
}
