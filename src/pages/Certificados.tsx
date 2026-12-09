import { Link } from 'react-router-dom';
import { Award, Bitcoin, Download, QrCode } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { Aparecer, seguirMouse } from '@/components/efectos';
import { fecha } from '@/lib/util';
import { Encabezado } from './MisCursos';

interface Certificado { codigo: string; titulo_curso: string; horas: number; nota: number | null; emitido_at: string; revocado_at: string | null; slug: string; sello_bloque: number | null; sello_pedido: boolean }

export default function Certificados() {
  const { datos, error, cargando } = useDatos(() => api<{ certificados: Certificado[] }>('/certificados'));

  return (
    <div className="relative">
      <div className="grilla-tec mascara-abajo pointer-events-none absolute inset-x-0 top-0 h-96" aria-hidden />
      <div className="container relative max-w-4xl py-10 md:py-14">
        <Encabezado rotulo="Tus logros" titulo="Mis" resaltado="certificados.">
          Cada certificado tiene un código y un QR, y queda registrado en la blockchain de Bitcoin: quien lo reciba puede comprobar que es auténtico.
        </Encabezado>
        <div className="space-y-5">
          {cargando && <Cargando />}
          {error && <Aviso>{error}</Aviso>}
          {datos && datos.certificados.length === 0 && (
            <Vacio titulo="Todavía no tenés certificados">Se emiten solos cuando completás un curso. <Link to="/mis-cursos" className="enlace">Ir a mis cursos</Link></Vacio>
          )}
          {datos?.certificados.map((c, i) => (
            <Aparecer key={c.codigo} retardo={i * 90}>
              <div onMouseMove={seguirMouse} className="tarjeta-tec group flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-deep to-[#3c7998] text-white shadow-lg transition-transform duration-500 group-hover:rotate-3 group-hover:scale-110">
                  <Award className="h-8 w-8" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-black leading-tight">{c.titulo_curso}</h2>
                  <p className="mt-1.5 text-sm font-medium text-foreground/65">
                    Emitido el {fecha(c.emitido_at)}{c.nota !== null ? ` · Nota ${c.nota}/100` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <p className="inline-flex items-center gap-1.5 rounded-lg bg-foreground/5 px-2.5 py-1 font-mono text-xs font-bold tracking-wide">{c.codigo}</p>
                    {!c.revocado_at && (c.sello_bloque || c.sello_pedido) && (
                      <p className="inline-flex items-center gap-1 rounded-lg bg-amber-100/70 px-2.5 py-1 text-xs font-bold text-amber-800" title="Constancia pública en la blockchain de Bitcoin (OpenTimestamps)">
                        <Bitcoin className="h-3.5 w-3.5" /> {c.sello_bloque ? `Registrado en Bitcoin · bloque ${c.sello_bloque.toLocaleString('es-AR')}` : 'Registro en Bitcoin en curso'}
                      </p>
                    )}
                  </div>
                  {c.revocado_at && <p className="mt-2 text-sm font-bold text-destructive">Este certificado fue revocado.</p>}
                </div>
                {!c.revocado_at && (
                  <div className="flex shrink-0 gap-2">
                    <a href={`/api/certificados/${c.codigo}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-primario"><Download className="h-4 w-4" /> PDF</a>
                    <Link to={`/verificar/${c.codigo}`} className="btn-secundario" title="Página pública de verificación"><QrCode className="h-4 w-4" /> Verificación</Link>
                  </div>
                )}
              </div>
            </Aparecer>
          ))}
        </div>
      </div>
    </div>
  );
}
