// Foto del docente con los asistentes de IA saliendo de la computadora (portada del curso en vivo).
// Los logos de Claude, Gemini y Perplexity son de Simple Icons (CC0); el de OpenAI no se publica ahí,
// así que ChatGPT va con un globo de chat neutro. Todo animado con CSS: sin peso extra.

import type { CSSProperties, ReactNode } from 'react';
import { MessageCircle } from 'lucide-react';

// Punto de salida: la pantalla de la notebook en la foto (en % del cuadro 4:5).
const ORIGEN = { x: 72, y: 60 };

const Svg = ({ d, color }: { d: string; color: string }) => (
  <svg viewBox="0 0 24 24" className="h-full w-full" fill={color} aria-hidden><path d={d} /></svg>
);

const CLAUDE = 'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z';
const GEMINI = 'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81';
const PERPLEXITY = 'M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z';

const ASISTENTES: Array<{ nombre: string; icono: ReactNode; x: number; y: number }> = [
  { nombre: 'Claude', icono: <Svg d={CLAUDE} color="#D97757" />, x: 20, y: 13 },
  { nombre: 'ChatGPT', icono: <MessageCircle className="h-full w-full text-[#0d0d0d]" strokeWidth={2.2} />, x: 78, y: 9 },
  { nombre: 'Gemini', icono: <Svg d={GEMINI} color="url(#degrade-gemini)" />, x: 16, y: 43 },
  { nombre: 'Perplexity', icono: <Svg d={PERPLEXITY} color="#1FB8CD" />, x: 84, y: 37 },
];

const CHISPAS = [-10, -5, 0, 4, 9, -7, 6, 2, -2, 12];

export default function FotoConIA() {
  return (
    <div className="foto-ia relative aspect-[4/5] overflow-hidden">
      {/* Degradé de Gemini, usado por su ícono */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <linearGradient id="degrade-gemini" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4796E3" /><stop offset="55%" stopColor="#9177C7" /><stop offset="100%" stopColor="#CA6673" />
          </linearGradient>
        </defs>
      </svg>

      <img src="/equipo/marco-en-vivo.jpg" alt="Marco Rossi, abogado, trabajando con inteligencia artificial en su estudio" width={1000} height={1333}
        className="h-full w-full object-cover object-[50%_35%]" />
      {/* Un velo navy para que los logos resalten sin perder la foto */}
      <div className="absolute inset-0 bg-gradient-to-b from-navy-deep/45 via-navy-deep/10 to-transparent" />

      {/* Luz que sale de la pantalla */}
      <div className="ia-brillo pointer-events-none absolute h-[30%] w-[52%] blur-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ left: `${ORIGEN.x}%`, top: `${ORIGEN.y - 4}%`, background: 'radial-gradient(closest-side, rgba(225,244,252,0.95), rgba(102,172,204,0.9) 22%, rgba(63,127,203,0.6) 48%, rgba(63,127,203,0.2) 70%, transparent 85%)' }} />

      {/* Chispas que suben */}
      {CHISPAS.map((dx, i) => (
        <span key={i} className="ia-chispa pointer-events-none absolute h-2 w-2 rounded-full bg-white shadow-[0_0_8px_4px_rgba(63,127,203,0.85)]"
          style={{ left: `${ORIGEN.x + dx}%`, top: `${ORIGEN.y - 2}%`, animationDelay: `${i * 0.45}s` } as CSSProperties} />
      ))}

      {/* Los asistentes salen de la pantalla y quedan flotando */}
      {ASISTENTES.map((a, i) => (
        <div key={a.nombre} className="ia-sale absolute -translate-x-1/2 -translate-y-1/2"
          style={{ '--ox': `${ORIGEN.x}%`, '--oy': `${ORIGEN.y}%`, '--x': `${a.x}%`, '--y': `${a.y}%`, left: `${a.x}%`, top: `${a.y}%`, animationDelay: `${0.3 + i * 0.15}s` } as CSSProperties}>
          <div className="ia-flota flex items-center gap-2 rounded-2xl bg-white/95 py-2 pl-2 pr-3 shadow-[0_12px_30px_-8px_rgba(1,16,30,0.6),0_0_0_1px_rgba(102,172,204,0.5),0_0_24px_rgba(102,172,204,0.45)] backdrop-blur"
            style={{ animationDelay: `${i * 0.7}s` }}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center sm:h-8 sm:w-8">{a.icono}</span>
            <span className="text-xs font-black text-navy-deep sm:text-sm">{a.nombre}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
