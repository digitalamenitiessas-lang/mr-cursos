import { Link } from 'react-router-dom';
import { ArrowRight, Award } from 'lucide-react';
import { api } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { Aparecer, Aro, seguirMouse } from '@/components/efectos';
import { Portada, type CursoLista } from './Inicio';
import { InstalarApp } from '@/components/alumno';

interface MiCurso extends CursoLista {
  clases_vistas: number; certificado: string | null; encuentros: number; encuentros_cumplidos: number;
  seguir: { clase_id: string; titulo: string; segundos: number; duracion: number } | null;
}

const reloj = (seg: number) => `${Math.floor(seg / 60)}:${String(Math.floor(seg % 60)).padStart(2, '0')}`;

/** Encabezado común de las pantallas del alumno. */
export function Encabezado({ rotulo, titulo, resaltado, children }: { rotulo: string; titulo: string; resaltado: string; children?: React.ReactNode }) {
  return (
    <header className="mb-10 animate-fade-in-up">
      <span className="pildora">{rotulo}</span>
      <h1 className="mt-4 text-4xl font-black leading-tight md:text-5xl">{titulo} <span className="texto-degrade-claro">{resaltado}</span></h1>
      {children && <p className="mt-3 max-w-2xl font-medium text-foreground/65">{children}</p>}
    </header>
  );
}

export default function MisCursos() {
  const { usuario } = useSesion();
  const { datos, error, cargando } = useDatos(() => api<{ cursos: MiCurso[] }>('/mis-cursos'));

  return (
    <div className="relative">
      <div className="grilla-tec mascara-abajo pointer-events-none absolute inset-x-0 top-0 h-96" aria-hidden />
      <div className="container relative py-10 md:py-14">
        <Encabezado rotulo="Tu espacio" titulo={`Hola, ${usuario?.nombre}.`} resaltado="Seguí aprendiendo." />
        <InstalarApp className="mb-8" />
        {cargando && <Cargando />}
        {error && <Aviso>{error}</Aviso>}
        {datos && datos.cursos.length === 0 && (
          <Vacio titulo="Todavía no estás inscripto en ningún curso">
            <Link to="/#cursos" className="btn-primario mt-5">Ver los cursos disponibles <ArrowRight className="h-4 w-4" /></Link>
          </Vacio>
        )}
        {datos && datos.cursos.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {datos.cursos.map((c, i) => {
              const vivo = c.modalidad === 'en_vivo';
              const pct = vivo ? (c.encuentros ? (c.encuentros_cumplidos / c.encuentros) * 100 : 0) : c.total_clases ? (c.clases_vistas / c.total_clases) * 100 : 0;
              return (
                <Aparecer key={c.id} retardo={i * 90}>
                  <div onMouseMove={seguirMouse} className="tarjeta-tec group flex h-full flex-col">
                    <Portada curso={c} />
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-start gap-4">
                        <h2 className="flex-1 text-lg font-black leading-tight">{c.titulo}</h2>
                        <Aro valor={pct} tam={54} />
                      </div>
                      <p className="mt-2 text-xs font-bold text-foreground/55">
                        {vivo ? `Curso en vivo${c.fechas_texto ? ` · ${c.fechas_texto}` : ''} · asististe a ${c.encuentros_cumplidos} de ${c.encuentros} encuentros` : <>{c.clases_vistas} de {c.total_clases} clases vistas{c.total_clases > c.clases_vistas ? ` · ${c.total_clases - c.clases_vistas === 1 ? 'te falta 1' : `te faltan ${c.total_clases - c.clases_vistas}`}` : ''}</>}
                      </p>
                      {!vivo && c.seguir && pct < 100 && c.seguir.segundos < c.seguir.duracion - 10 && (
                        <p className="mt-2 text-xs font-semibold text-accent">Quedaste en «{c.seguir.titulo}», minuto {reloj(c.seguir.segundos)}</p>
                      )}
                      <div className="mt-6 flex flex-1 items-end gap-2">
                        <Link to={!vivo && c.seguir && pct < 100 ? `/aprender/${c.slug}/clase/${c.seguir.clase_id}` : `/aprender/${c.slug}`} className="btn-primario flex-1">
                          <span className="con-brillo absolute inset-0" />
                          {vivo ? 'Ir al aula' : c.clases_vistas === 0 ? 'Empezar' : pct >= 100 ? 'Repasar' : 'Continuar'} <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        </Link>
                        {c.certificado && (
                          <a href={`/api/certificados/${c.certificado}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-secundario" title="Ver mi certificado" aria-label="Ver mi certificado">
                            <Award className="h-4 w-4" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </Aparecer>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
