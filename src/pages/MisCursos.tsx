import { Link } from 'react-router-dom';
import { Award } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Barra, Cargando, Vacio, useDatos } from '@/components/ui';
import { Portada, type CursoLista } from './Inicio';

interface MiCurso extends CursoLista { clases_vistas: number; certificado: string | null }

export default function MisCursos() {
  const { datos, error, cargando } = useDatos(() => api<{ cursos: MiCurso[] }>('/mis-cursos'));

  return (
    <div className="container py-10">
      <h1 className="text-2xl font-bold">Mis cursos</h1>
      <div className="mt-6">
        {cargando && <Cargando />}
        {error && <Aviso>{error}</Aviso>}
        {datos && datos.cursos.length === 0 && (
          <Vacio titulo="Todavía no estás inscripto en ningún curso">
            <Link to="/" className="btn-primario mt-4">Ver los cursos disponibles</Link>
          </Vacio>
        )}
        {datos && datos.cursos.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {datos.cursos.map((c) => {
              const pct = c.total_clases ? (c.clases_vistas / c.total_clases) * 100 : 0;
              return (
                <div key={c.id} className="tarjeta flex flex-col overflow-hidden">
                  <Portada curso={c} />
                  <div className="flex flex-1 flex-col p-5">
                    <h2 className="font-bold leading-snug">{c.titulo}</h2>
                    <div className="mt-4">
                      <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
                        <span>{c.clases_vistas} de {c.total_clases} clases</span>
                        <span>{Math.round(pct)}%</span>
                      </div>
                      <Barra valor={pct} />
                    </div>
                    <div className="mt-5 flex flex-1 items-end gap-2">
                      <Link to={`/aprender/${c.slug}`} className="btn-primario flex-1">{c.clases_vistas === 0 ? 'Empezar' : pct >= 100 ? 'Repasar' : 'Continuar'}</Link>
                      {c.certificado && (
                        <a href={`/api/certificados/${c.certificado}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-secundario" title="Ver mi certificado">
                          <Award className="h-4 w-4" /> Certificado
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
