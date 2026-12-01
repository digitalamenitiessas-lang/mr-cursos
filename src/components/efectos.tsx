// Piezas de animación compartidas: aparición al hacer scroll, títulos que entran palabra por palabra,
// fondos con grilla y luces, y el foco de luz que sigue al mouse. Mismo criterio que la landing del estudio.

import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/lib/util';

export function useEnVista<T extends Element = HTMLDivElement>(umbral = 0.12) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setVisible(true); obs.disconnect(); }
    }, { threshold: umbral, rootMargin: '0px 0px -40px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [umbral]);

  return { ref, visible };
}

/** Envuelve algo para que suba y aparezca cuando entra en pantalla. `retardo` en milisegundos. */
export function Aparecer({ children, retardo = 0, className, as: Etiqueta = 'div' }: { children: ReactNode; retardo?: number; className?: string; as?: 'div' | 'li' | 'section' }) {
  const { ref, visible } = useEnVista<HTMLDivElement>();
  return (
    <Etiqueta ref={ref as never} className={cn('aparece', visible && 'visible', className)} style={{ transitionDelay: `${retardo}ms` }}>
      {children}
    </Etiqueta>
  );
}

/** Título cuyas palabras entran de a una; las de `resaltar` van con el degradé de la marca. */
export function TituloEscalonado({ texto, resaltar = [], className, as: Etiqueta = 'h2', claro = false }: {
  texto: string; resaltar?: string[]; className?: string; as?: 'h1' | 'h2'; claro?: boolean;
}) {
  const { ref, visible } = useEnVista<HTMLHeadingElement>(0.2);
  return (
    <Etiqueta ref={ref} className={cn('flex flex-wrap gap-x-[0.28em]', className)}>
      {texto.split(' ').map((palabra, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span
            className={cn('inline-block transition-all duration-700 ease-out', visible ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0')}
            style={{ transitionDelay: `${80 + i * 55}ms` }}
          >
            {resaltar.includes(palabra.replace(/[,.]/g, ''))
              ? <span className={claro ? 'texto-degrade-claro' : 'texto-degrade'}>{palabra}</span>
              : palabra}
          </span>
        </Fragment>
      ))}
    </Etiqueta>
  );
}

/** Fondo de las secciones oscuras: grilla que se desplaza y dos luces difusas. */
export function FondoTecnico({ className }: { className?: string }) {
  return (
    <div className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)} aria-hidden>
      <div className="grilla-tec-oscura mascara-radial absolute inset-0 animate-grid-flow" />
      <div className="absolute -right-32 -top-40 h-[34rem] w-[34rem] animate-pulse-slow rounded-full bg-[#4c93b5]/25 blur-[130px]" />
      <div className="absolute -bottom-48 -left-32 h-[28rem] w-[28rem] animate-pulse-slow rounded-full bg-indigo-500/20 blur-[120px] [animation-delay:2s]" />
    </div>
  );
}

/** Para `.tarjeta-tec`: guarda la posición del mouse y el degradé lo sigue. */
export function seguirMouse(e: MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - r.top}px`);
}

/** Inclina levemente el elemento hacia el mouse (el certificado de muestra). */
export function useInclinacion(maximo = 9) {
  const [estilo, setEstilo] = useState<CSSProperties>({});
  return {
    estilo: { transition: 'transform 0.35s ease-out', transformStyle: 'preserve-3d' as const, ...estilo },
    onMouseMove: (e: MouseEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      setEstilo({ transform: `rotateY(${x * maximo}deg) rotateX(${-y * maximo}deg) scale(1.02)` });
    },
    onMouseLeave: () => setEstilo({ transform: 'rotateY(-7deg) rotateX(4deg)' }),
  };
}

/** Número que cuenta hacia arriba cuando entra en pantalla. */
export function Contador({ valor, className }: { valor: number; className?: string }) {
  const { ref, visible } = useEnVista<HTMLSpanElement>(0.4);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const inicio = performance.now();
    let cuadro = 0;
    const paso = (ahora: number) => {
      const t = Math.min(1, (ahora - inicio) / 900);
      setN(Math.round(valor * (1 - Math.pow(1 - t, 3))));
      if (t < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [visible, valor]);
  return <span ref={ref} className={className}>{n}</span>;
}

/** Aro de avance (porcentaje) con trazo animado. */
export function Aro({ valor, tam = 56, grosor = 5, className, children }: { valor: number; tam?: number; grosor?: number; className?: string; children?: ReactNode }) {
  const r = (tam - grosor) / 2;
  const largo = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, valor));
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: tam, height: tam }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <svg width={tam} height={tam} className="-rotate-90">
        <circle cx={tam / 2} cy={tam / 2} r={r} fill="none" strokeWidth={grosor} className="stroke-foreground/10" />
        <circle cx={tam / 2} cy={tam / 2} r={r} fill="none" strokeWidth={grosor} strokeLinecap="round"
          className={pct >= 100 ? 'stroke-exito' : 'stroke-accent'} strokeDasharray={largo} strokeDashoffset={largo * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-xs font-black">{children ?? `${Math.round(pct)}%`}</div>
    </div>
  );
}
