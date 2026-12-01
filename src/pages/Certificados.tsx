import { Link } from 'react-router-dom';
import { Award, Download, ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { fecha } from '@/lib/util';

interface Certificado { codigo: string; titulo_curso: string; horas: number; nota: number | null; emitido_at: string; revocado_at: string | null; slug: string }

export default function Certificados() {
  const { datos, error, cargando } = useDatos(() => api<{ certificados: Certificado[] }>('/certificados'));

  return (
    <div className="container max-w-3xl py-10">
      <h1 className="text-2xl font-bold">Mis certificados</h1>
      <p className="mt-2 text-sm text-muted-foreground">Cada certificado tiene un código y un QR: quien lo reciba puede comprobar que es auténtico.</p>
      <div className="mt-6 space-y-4">
        {cargando && <Cargando />}
        {error && <Aviso>{error}</Aviso>}
        {datos && datos.certificados.length === 0 && (
          <Vacio titulo="Todavía no tenés certificados">Se emiten solos cuando completás un curso. <Link to="/mis-cursos" className="enlace">Ir a mis cursos</Link></Vacio>
        )}
        {datos?.certificados.map((c) => (
          <div key={c.codigo} className="tarjeta flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy-deep text-white"><Award className="h-6 w-6" /></div>
            <div className="min-w-0 flex-1">
              <h2 className="font-bold leading-snug">{c.titulo_curso}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Emitido el {fecha(c.emitido_at)}{c.nota !== null ? ` · Nota ${c.nota}/100` : ''} · Código <span className="font-mono font-semibold text-foreground">{c.codigo}</span>
              </p>
              {c.revocado_at && <p className="mt-1 text-sm font-semibold text-destructive">Este certificado fue revocado.</p>}
            </div>
            {!c.revocado_at && (
              <div className="flex shrink-0 gap-2">
                <a href={`/api/certificados/${c.codigo}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-primario"><Download className="h-4 w-4" /> PDF</a>
                <Link to={`/verificar/${c.codigo}`} className="btn-secundario" title="Página pública de verificación"><ExternalLink className="h-4 w-4" /> Verificación</Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
