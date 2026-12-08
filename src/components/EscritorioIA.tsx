// Portada del curso en vivo: un escritorio donde van apareciendo ventanas de trabajo con IA
// (un prompt que se escribe, conectores y skills que se activan, un agente que avanza y el borrador listo).
// Todo sale de un reloj que vuelve a empezar; con «reducir movimiento» queda quieto en el cuadro final.

import { useEffect, useState, type ReactNode } from 'react';
import { Check, FileText, Globe, Loader2, Mail, CalendarDays, FolderOpen, Sparkles, TerminalSquare, Plug, Puzzle } from 'lucide-react';
import { cn } from '@/lib/util';

const CICLO = 19_000;
const PASO = 80;

const PROMPT = 'Revisá el expediente García c/ Banco Norte y preparame la contestación de demanda con el criterio del estudio.';
const RESPUESTA = [
  'Leí la demanda y la documental.',
  'Encontré 3 defensas posibles y 2 fallos locales que sirven.',
  'Te armo el borrador con nuestro formato.',
];
const CONECTORES = [
  { icono: FolderOpen, nombre: 'Google Drive', detalle: 'Carpeta del expediente' },
  { icono: Mail, nombre: 'Gmail', detalle: 'Cédulas y notificaciones' },
  { icono: CalendarDays, nombre: 'Calendario', detalle: 'Vencimientos' },
  { icono: Globe, nombre: 'Claude in Chrome', detalle: 'Portal judicial' },
];
const SKILLS = ['escritos-del-estudio', 'plazos-procesales', 'jurisprudencia-local', 'citas-verificadas'];
const PASOS_AGENTE = [
  'Leyendo el expediente (48 fojas)',
  'Buscando jurisprudencia local',
  'Calculando el plazo: vence el 22/12',
  'Redactando la contestación',
  'Verificando cada cita',
];

// Momento (ms) en que entra cada cosa.
const T = { chat: 200, prompt: 700, respuesta: 4200, conectores: 5600, skills: 8600, agente: 11200, listo: 16000, salida: 18300 };

function useReloj(): number {
  const [t, setT] = useState(T.listo + 1500);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const inicio = performance.now();
    setT(0);
    const id = window.setInterval(() => setT((performance.now() - inicio) % CICLO), PASO);
    return () => window.clearInterval(id);
  }, []);
  return t;
}

const entre = (t: number, desde: number, cada: number, total: number) => Math.max(0, Math.min(total, Math.floor((t - desde) / cada) + 1));

function Ventana({ visible, atras, className, icono, titulo, children }: { visible: boolean; atras?: boolean; className?: string; icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <div className={cn('absolute overflow-hidden rounded-xl border border-white/15 bg-[#0b1a2c]/95 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.75),0_0_0_1px_rgba(102,172,204,0.15)] backdrop-blur transition-all duration-500 ease-out',
      visible ? (atras ? 'translate-y-0 scale-[0.96] opacity-35 saturate-50' : 'translate-y-0 scale-100 opacity-100') : 'pointer-events-none translate-y-4 scale-95 opacity-0', className)}>
      <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-2">
        <span className="flex gap-1"><i className="h-2 w-2 rounded-full bg-white/25" /><i className="h-2 w-2 rounded-full bg-white/25" /><i className="h-2 w-2 rounded-full bg-white/25" /></span>
        <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-white/60">{icono}{titulo}</span>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

export default function EscritorioIA() {
  const t = useReloj();
  const saliendo = t > T.salida;
  const ver = (desde: number) => t >= desde && !saliendo;

  const letras = Math.min(PROMPT.length, Math.max(0, Math.floor((t - T.prompt) / 30)));
  const escribiendo = t >= T.prompt && letras < PROMPT.length;
  const pensando = t >= T.prompt + PROMPT.length * 30 && t < T.respuesta;
  const lineas = entre(t, T.respuesta, 450, RESPUESTA.length);
  const conectores = entre(t, T.conectores + 500, 550, CONECTORES.length);
  const skills = entre(t, T.skills + 400, 500, SKILLS.length);
  const pasos = entre(t, T.agente + 300, 900, PASOS_AGENTE.length);

  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-4xl sm:aspect-[4/5] bg-gradient-to-br from-[#06192b] via-[#0b2540] to-[#12324a]" role="img"
      aria-label="Ventanas de trabajo con inteligencia artificial: un pedido al asistente, conectores y skills que se activan y un agente que prepara una contestación de demanda">
      <div className="grilla-tec-oscura absolute inset-0 opacity-70" aria-hidden />
      <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/25 blur-3xl" aria-hidden />
      <div className="absolute -bottom-24 -left-10 h-64 w-64 rounded-full bg-[#3F7FCB]/25 blur-3xl" aria-hidden />

      <div aria-hidden className="absolute inset-0 text-white">
        {/* 1. El pedido */}
        <Ventana visible={ver(T.chat)} atras={t >= T.agente} className="left-[5%] top-[5%] w-[78%]" icono={<Sparkles className="h-3 w-3 text-accent-claro" />} titulo="Asistente · Estudio">
          <p className="ml-auto w-fit max-w-[92%] rounded-lg rounded-br-sm bg-accent/90 px-2.5 py-1.5 text-[11px] font-semibold leading-snug sm:text-xs">
            {PROMPT.slice(0, letras)}{escribiendo && <span className="cursor-ia">▍</span>}
            {letras === 0 && <span className="cursor-ia">▍</span>}
          </p>
          {(pensando || lineas > 0) && (
            <div className="mt-2 space-y-1 text-[11px] font-medium leading-snug text-white/80 sm:text-xs">
              {pensando && <p className="flex items-center gap-1.5 text-white/55"><Loader2 className="h-3 w-3 animate-spin" /> Pensando…</p>}
              {RESPUESTA.slice(0, lineas).map((l) => <p key={l} className="animate-fade-in">{l}</p>)}
            </div>
          )}
        </Ventana>

        {/* 2. Conectores */}
        <Ventana visible={ver(T.conectores)} atras={t >= T.agente + 500} className="right-[4%] top-[36%] w-[56%]" icono={<Plug className="h-3 w-3 text-accent-claro" />} titulo="Conectores">
          <ul className="space-y-1.5">
            {CONECTORES.map(({ icono: Icono, nombre, detalle }, i) => {
              const on = i < conectores;
              return (
                <li key={nombre} className="flex items-center gap-2">
                  <Icono className="h-3.5 w-3.5 shrink-0 text-white/70" />
                  <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-[11px] font-bold">{nombre}</span><span className="block truncate text-[9px] text-white/45">{detalle}</span></span>
                  <span className={cn('relative h-3.5 w-6 shrink-0 rounded-full transition-colors duration-300', on ? 'bg-emerald-400' : 'bg-white/20')}>
                    <span className={cn('absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-all duration-300', on ? 'left-3' : 'left-0.5')} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Ventana>

        {/* 3. Skills */}
        <Ventana visible={ver(T.skills)} atras={t >= T.agente + 1000} className="left-[4%] top-[50%] w-[50%]" icono={<Puzzle className="h-3 w-3 text-accent-claro" />} titulo="Skills">
          <ul className="space-y-1.5">
            {SKILLS.map((s, i) => {
              const cargando = i === skills - 1 && t < T.skills + 400 + skills * 500 - 150;
              const activa = i < skills && !cargando;
              return (
                <li key={s} className={cn('flex items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-[10px] transition-colors duration-300', activa ? 'bg-accent/20 text-white' : 'text-white/45')}>
                  {cargando ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-accent-claro" /> : activa ? <Check className="h-3 w-3 shrink-0 text-emerald-400" /> : <span className="h-3 w-3 shrink-0 rounded-sm border border-white/25" />}
                  <span className="truncate">{s}</span>
                </li>
              );
            })}
          </ul>
        </Ventana>

        {/* 4. El agente trabajando */}
        <Ventana visible={ver(T.agente)} className="bottom-[9%] right-[5%] w-[78%]" icono={<TerminalSquare className="h-3 w-3 text-accent-claro" />} titulo="Agente legal">
          <ul className="space-y-1 font-mono text-[10px] leading-snug sm:text-[11px]">
            {PASOS_AGENTE.slice(0, pasos).map((p, i) => {
              const enCurso = i === pasos - 1 && t < T.listo;
              return (
                <li key={p} className={cn('flex items-center gap-1.5 animate-fade-in', enCurso ? 'text-white' : 'text-white/60')}>
                  {enCurso ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-accent-claro" /> : <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
                  <span className="truncate">{p}</span>
                </li>
              );
            })}
          </ul>
        </Ventana>

        {/* 5. El resultado */}
        <div className={cn('absolute left-1/2 top-[30%] z-10 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-2xl bg-white py-2.5 pl-2.5 pr-4 text-navy-deep shadow-[0_18px_40px_-10px_rgba(0,0,0,0.7),0_0_30px_rgba(102,172,204,0.6)] transition-all duration-500',
          ver(T.listo) ? 'scale-100 opacity-100' : 'scale-90 opacity-0')}>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-white"><FileText className="h-4 w-4" /></span>
          <span className="leading-tight"><span className="block text-xs font-black">Borrador listo</span><span className="block text-[10px] font-semibold text-navy-medium">contestacion-garcia.docx</span></span>
        </div>
      </div>
    </div>
  );
}
