// Página pública de verificación: es a donde lleva el QR del certificado.

import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Search, ShieldAlert, ShieldX } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Cargando, useDatos } from '@/components/ui';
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
}

function Dato({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b py-3 last:border-b-0 sm:flex-row sm:gap-4">
      <dt className="w-40 shrink-0 text-sm text-muted-foreground">{rotulo}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function Ficha({ codigo }: { codigo: string }) {
  const { datos, error, cargando } = useDatos(() => api<Resultado>(`/verificar/${encodeURIComponent(codigo)}`), [codigo]);
  if (cargando) return <Cargando texto="Verificando…" />;
  if (error || !datos) return <Aviso>{error}</Aviso>;

  if (datos.estado === 'inexistente') {
    return (
      <div className="tarjeta border-destructive/30 p-6 text-center">
        <ShieldX className="mx-auto h-12 w-12 text-destructive" />
        <h2 className="mt-3 text-xl font-bold">No encontramos ese certificado</h2>
        <p className="mt-2 text-sm text-muted-foreground">El código <span className="font-mono font-semibold">{codigo.toUpperCase()}</span> no corresponde a ningún certificado emitido por el estudio. Revisá que esté bien escrito.</p>
      </div>
    );
  }
  if (datos.estado === 'revocado') {
    return (
      <div className="tarjeta border-amber-400/50 p-6 text-center">
        <ShieldAlert className="mx-auto h-12 w-12 text-amber-600" />
        <h2 className="mt-3 text-xl font-bold">Certificado revocado</h2>
        <p className="mt-2 text-sm text-muted-foreground">El certificado <span className="font-mono font-semibold">{datos.codigo}</span> fue dado de baja el {fecha(datos.revocado_at!)} y ya no es válido.</p>
      </div>
    );
  }
  return (
    <div className="tarjeta overflow-hidden">
      <div className="flex items-center gap-3 bg-exito px-6 py-4 text-white">
        <BadgeCheck className="h-8 w-8 shrink-0" />
        <div>
          <h2 className="text-lg font-bold leading-tight">Certificado válido</h2>
          <p className="text-sm text-white/85">Emitido por el Estudio Jurídico Marco Rossi</p>
        </div>
      </div>
      <dl className="px-6 py-2">
        <Dato rotulo="Otorgado a">{datos.nombre_alumno}</Dato>
        <Dato rotulo="Curso">{datos.titulo_curso}</Dato>
        <Dato rotulo="Docente">{datos.docente}</Dato>
        {datos.horas! > 0 && <Dato rotulo="Carga horaria">{datos.horas} horas</Dato>}
        {datos.nota !== null && <Dato rotulo="Calificación">{datos.nota}/100</Dato>}
        <Dato rotulo="Fecha de emisión">{fecha(datos.emitido_at!)}</Dato>
        <Dato rotulo="Código"><span className="font-mono">{datos.codigo}</span></Dato>
      </dl>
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
    <div className="container max-w-2xl py-12">
      <h1 className="text-2xl font-bold">Verificar un certificado</h1>
      <p className="mt-2 text-sm text-muted-foreground">Ingresá el código que figura en el certificado (o escaneá su QR) para comprobar que es auténtico.</p>
      <form onSubmit={buscar} className="mt-6 flex gap-2">
        <input className="campo font-mono uppercase" placeholder="MR-XXXXX-XXXXX" value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Código del certificado" maxLength={20} />
        <button className="btn-primario shrink-0"><Search className="h-4 w-4" /> Verificar</button>
      </form>
      {codigo && <div className="mt-8"><Ficha codigo={codigo} /></div>}
    </div>
  );
}
