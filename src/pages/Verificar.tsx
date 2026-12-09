// Página pública de verificación: es a donde lleva el QR del certificado.

import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bitcoin, FileDown, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Cargando, Sello, useDatos } from '@/components/ui';
import { FondoTecnico } from '@/components/efectos';
import { fecha } from '@/lib/util';

interface Resultado {
  estado: 'valido' | 'revocado' | 'inexistente';
  codigo?: string;
  nombre_alumno?: string;
  titulo_curso?: string;
  docente?: string;
  horas?: number;
  nota?: number | null;
  emitido_at?: string;
  revocado_at?: string;
  huella?: string | null;
  bitcoin?: { estado: 'registrado'; bloque: number; fecha: string } | { estado: 'en_curso' } | null;
}

/** El registro del certificado en la blockchain de Bitcoin (OpenTimestamps). */
function RegistroBitcoin({ codigo, bitcoin }: { codigo: string; bitcoin: NonNullable<Resultado['bitcoin']> }) {
  if (bitcoin.estado === 'en_curso') {
    return (
      <div className="flex gap-4 border-t bg-amber-50/60 px-7 py-5">
        <Bitcoin className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" />
        <div>
          <p className="font-black">Registro en la blockchain de Bitcoin en curso</p>
          <p className="mt-1 text-sm text-muted-foreground">El certificado ya se mandó a registrar. Queda confirmado en un bloque de Bitcoin en unas horas.</p>
        </div>
      </div>
    );
  }
  const base = `/api/verificar/${encodeURIComponent(codigo)}`;
  return (
    <div className="flex gap-4 border-t bg-amber-50/60 px-7 py-6">
      <Bitcoin className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" />
      <div className="min-w-0">
        <p className="font-black">Registrado en la blockchain de Bitcoin</p>
        <p className="mt-0.5 text-sm font-semibold text-navy-medium">Bloque {bitcoin.bloque.toLocaleString('es-AR')}{bitcoin.fecha ? ` · ${fecha(bitcoin.fecha)}` : ''}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Es una constancia pública de que este certificado existía con estos datos en esa fecha y de que no se modificó después.
          Se puede comprobar sin depender del estudio: bajá los dos archivos y cargalos en{' '}
          <a href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer" className="enlace">opentimestamps.org</a>.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`${base}/datos`} className="btn-secundario btn-chico"><FileDown className="h-3.5 w-3.5" /> Datos del certificado (.txt)</a>
          <a href={`${base}/ots`} className="btn-secundario btn-chico"><FileDown className="h-3.5 w-3.5" /> Comprobante (.ots)</a>
        </div>
      </div>
    </div>
  );
}

function Dato({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b py-4 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <dt className="w-44 shrink-0 text-[11px] font-black uppercase tracking-widest text-muted-foreground">{rotulo}</dt>
      <dd className="text-base font-bold">{children}</dd>
    </div>
  );
}

function Ficha({ codigo }: { codigo: string }) {
  const { datos, error, cargando } = useDatos(() => api<Resultado>(`/verificar/${encodeURIComponent(codigo)}`), [codigo]);
  if (cargando) return <Cargando texto="Verificando…" />;
  if (error || !datos) return <Aviso>{error}</Aviso>;

  if (datos.estado === 'inexistente') {
    return (
      <div className="animate-fade-in-up rounded-4xl border-2 border-destructive/25 bg-card p-10 text-center shadow-medium">
        <Sello tipo="error" />
        <h2 className="mt-6 text-2xl font-black">No encontramos ese certificado</h2>
        <p className="mt-2 text-sm text-muted-foreground">El código <span className="font-mono font-semibold">{codigo.toUpperCase()}</span> no corresponde a ningún certificado emitido por el estudio. Revisá que esté bien escrito.</p>
      </div>
    );
  }
  if (datos.estado === 'revocado') {
    return (
      <div className="animate-fade-in-up rounded-4xl border-2 border-amber-400/60 bg-card p-10 text-center shadow-medium">
        <Sello tipo="error" />
        <h2 className="mt-6 text-2xl font-black">Certificado revocado</h2>
        <p className="mt-2 text-sm text-muted-foreground">El certificado <span className="font-mono font-semibold">{datos.codigo}</span> fue dado de baja el {fecha(datos.revocado_at!)} y ya no es válido.</p>
      </div>
    );
  }
  return (
    <div className="animate-fade-in-up overflow-hidden rounded-4xl border border-foreground/10 bg-card shadow-strong">
      <div className="relative overflow-hidden bg-gradient-to-br from-emerald-700 to-emerald-500 px-6 py-10 text-center text-white">
        <div className="grilla-tec-oscura pointer-events-none absolute inset-0" aria-hidden />
        <Sello tipo="exito" className="[&>span:last-child]:bg-white [&>span:last-child]:text-emerald-600 [&>span]:bg-white" />
        <h2 className="relative mt-5 text-3xl font-black leading-tight">Certificado válido</h2>
        <p className="relative mt-1 text-sm font-semibold text-white/85">Emitido por el Estudio Jurídico Marco Rossi</p>
      </div>
      <dl className="px-7 py-3">
        <Dato rotulo="Otorgado a">{datos.nombre_alumno}</Dato>
        <Dato rotulo="Curso">{datos.titulo_curso}</Dato>
        <Dato rotulo="Docente">{datos.docente}</Dato>
        {datos.horas! > 0 && <Dato rotulo="Carga horaria">{datos.horas} {datos.horas === 1 ? 'hora' : 'horas'}</Dato>}
        {datos.nota !== null && <Dato rotulo="Calificación">{datos.nota}/100</Dato>}
        <Dato rotulo="Fecha de emisión">{fecha(datos.emitido_at!)}</Dato>
        <Dato rotulo="Código"><span className="font-mono">{datos.codigo}</span></Dato>
        <Dato rotulo="En convenio con"><img src="/aliados/irl1.png" alt="IRL1" className="h-9 w-auto brightness-0" /></Dato>
      </dl>
      {datos.bitcoin && <RegistroBitcoin codigo={datos.codigo!} bitcoin={datos.bitcoin} />}
    </div>
  );
}

export default function Verificar() {
  const { codigo } = useParams();
  const navegar = useNavigate();
  const [valor, setValor] = useState(codigo ?? '');

  function buscar(e: FormEvent) {
    e.preventDefault();
    const limpio = valor.trim().toUpperCase();
    if (limpio) navegar(`/verificar/${encodeURIComponent(limpio)}`);
  }

  return (
    <>
    <section className="relative -mt-24 overflow-hidden bg-navy-deep pb-28 pt-24 text-white">
      <FondoTecnico />
      <div className="container relative max-w-2xl py-12 text-center md:py-16">
        <span className="pildora pildora-clara animate-fade-in-up">Verificación pública</span>
        <h1 className="mt-5 animate-fade-in-up text-4xl font-black leading-tight retardo-1 md:text-5xl">Verificar un <span className="texto-degrade">certificado.</span></h1>
        <p className="mx-auto mt-4 max-w-lg animate-fade-in-up font-medium text-white/70 retardo-2">Ingresá el código que figura en el certificado, o escaneá su QR, para comprobar que es auténtico. Cada certificado queda, además, registrado en la blockchain de Bitcoin.</p>
      </div>
    </section>
    <div className="container relative -mt-24 max-w-2xl pb-16">
      <form onSubmit={buscar} className="flex animate-fade-in-up gap-2 rounded-3xl border border-foreground/10 bg-card p-2.5 shadow-strong retardo-3">
        <input className="campo border-transparent font-mono text-base uppercase tracking-wider focus:border-transparent focus:ring-0" placeholder="MR-XXXXX-XXXXX" value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Código del certificado" maxLength={20} />
        <button className="btn-primario shrink-0"><Search className="h-4 w-4" /> Verificar</button>
      </form>
      {codigo && <div className="mt-8"><Ficha key={codigo} codigo={codigo} /></div>}
    </div>
    </>
  );
}
