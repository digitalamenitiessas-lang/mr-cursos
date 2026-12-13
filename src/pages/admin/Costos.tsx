// Costos y consumo de la plataforma: respaldo en R2, disco del servidor, transcripción (Groq), IA y correos.
// Los mismos topes disparan los avisos por mail (server/costos.ts).

import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { Aviso, Cargando, useDatos } from '@/components/ui';
import { ars, cn, fechaCorta, usd } from '@/lib/util';

interface Costos {
  r2: { configurado: boolean; medido_at: string | null; bytes: number; objetos: number; gratis_bytes: number; usd_mes: number };
  vps: { libre_bytes: number | null; archivos_bytes: number; archivos: number; minimo_bytes: number };
  groq: { hora: number; hoy: number; mes: number; mes_usd: number; mes_usd_si_pagara: number; tope_hora: number; tope_dia: number };
  ia: { usos: { uso: string; llamadas: number; usd: number }[]; usd_mes: number; aviso_usd: number };
  correos: { hoy: number; mes: number; tope_dia: number; tope_mes: number };
  ingresos_mes: { moneda: 'USD' | 'ARS'; proveedor: string; cantidad: number; centavos: number }[];
  total_usd_mes: number;
}

const GB = 1024 ** 3;
const gb = (b: number) => `${(b / GB).toLocaleString('es-AR', { maximumFractionDigits: 2 })} GB`;
const horas = (s: number) => `${(s / 3600).toLocaleString('es-AR', { maximumFractionDigits: 1 })} h`;
const dolares = (n: number) => `US$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Barra({ valor, tope }: { valor: number; tope: number }) {
  const p = tope > 0 ? Math.min(100, (valor / tope) * 100) : 0;
  return (
    <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
      <div className={cn('h-full rounded-full', p >= 100 ? 'bg-red-500' : p >= 80 ? 'bg-amber-500' : 'bg-accent')} style={{ width: `${p}%` }} />
    </div>
  );
}

function Tarjeta({ titulo, valor, detalle, children }: { titulo: string; valor: string; detalle?: ReactNode; children?: ReactNode }) {
  return (
    <article className="rounded-3xl border bg-card p-5 shadow-soft">
      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-2xl font-black">{valor}</p>
      {children}
      {detalle && <div className="mt-2 text-sm text-muted-foreground">{detalle}</div>}
    </article>
  );
}

export function CostosAdmin() {
  const { datos, error } = useDatos(() => api<{ costos: Costos }>('/admin/costos'));
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return <Cargando />;
  const c = datos.costos;
  const ingresos = c.ingresos_mes.reduce<Record<string, number>>((t, p) => ({ ...t, [p.moneda]: (t[p.moneda] ?? 0) + p.centavos }), {});

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Tarjeta
          titulo="Gasto estimado de este mes"
          valor={dolares(c.total_usd_mes)}
          detalle="Respaldo en R2 (lo que pasa de 10 GB), IA y transcripción con OpenAI cuando Groq no anda. El servidor y el dominio se pagan aparte."
        />
        <Tarjeta
          titulo="Ingresos de este mes"
          valor={[ingresos.USD ? usd(ingresos.USD) : '', ingresos.ARS ? ars(ingresos.ARS) : ''].filter(Boolean).join(' + ') || 'Sin ventas'}
          detalle={c.ingresos_mes.map((p) => `${p.cantidad} por ${({ mercadopago: 'Mercado Pago', transferencia: 'transferencia' } as Record<string, string>)[p.proveedor] ?? 'Stripe'}`).join(' · ') || undefined}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Tarjeta
          titulo="Respaldo en Cloudflare R2"
          valor={c.r2.configurado ? `${gb(c.r2.bytes)} de ${gb(c.r2.gratis_bytes)} gratis` : 'Sin medir'}
          detalle={c.r2.configurado
            ? <>{c.r2.objetos} archivos · medido el {c.r2.medido_at ? fechaCorta(c.r2.medido_at) : '—'}.{' '}
                {c.r2.usd_mes > 0 ? `Se paga ${dolares(c.r2.usd_mes)} por mes.` : 'Sin costo.'} Avisa por mail al 80 % y al pasarse.</>
            : 'El respaldo diario todavía no midió el uso.'}
        >
          <Barra valor={c.r2.bytes} tope={c.r2.gratis_bytes} />
        </Tarjeta>

        <Tarjeta
          titulo="Transcripción (Groq, plan gratis)"
          valor={`${horas(c.groq.hoy)} de ${horas(c.groq.tope_dia)} hoy`}
          detalle={<>Última hora: {horas(c.groq.hora)} de {horas(c.groq.tope_hora)}. Este mes: {horas(c.groq.mes)}
            {c.groq.mes_usd_si_pagara > 0 ? ` (en plan pago serían ${dolares(c.groq.mes_usd_si_pagara)})` : ''}{c.groq.mes_usd > 0 ? `; respaldo con OpenAI: ${dolares(c.groq.mes_usd)}` : ''}. Si se pasa no cobra: la transcripción espera y sigue sola.</>}
        >
          <Barra valor={c.groq.hoy} tope={c.groq.tope_dia} />
        </Tarjeta>

        <Tarjeta
          titulo="Correos (Resend, plan gratis)"
          valor={`${c.correos.mes} de ${c.correos.tope_mes} este mes`}
          detalle={`Hoy: ${c.correos.hoy} de ${c.correos.tope_dia}. Pasado el tope, los correos no salen hasta el día o el mes siguiente.`}
        >
          <Barra valor={c.correos.mes} tope={c.correos.tope_mes} />
        </Tarjeta>

        <Tarjeta
          titulo="IA (OpenRouter)"
          valor={`${dolares(c.ia.usd_mes)} este mes`}
          detalle={<>
            Avisa por mail al pasar {dolares(c.ia.aviso_usd)}.
            {c.ia.usos.length > 0 && (
              <ul className="mt-2 space-y-0.5">
                {c.ia.usos.map((u) => <li key={u.uso}>{u.uso}: {u.llamadas} · {dolares(u.usd)}</li>)}
              </ul>
            )}
          </>}
        >
          <Barra valor={c.ia.usd_mes} tope={c.ia.aviso_usd} />
        </Tarjeta>

        <Tarjeta
          titulo="Disco del servidor"
          valor={c.vps.libre_bytes != null ? `${gb(c.vps.libre_bytes)} libres` : 'Sin dato'}
          detalle={`${c.vps.archivos} videos y archivos ocupan ${gb(c.vps.archivos_bytes)}. Avisa por mail con menos de ${gb(c.vps.minimo_bytes)} libres.`}
        />
      </div>
      <p className="text-xs text-muted-foreground">El día 1 de cada mes llega por mail un resumen con estos números.</p>
    </div>
  );
}
