import { Link } from 'react-router-dom';
import { Award, BookOpen, CheckCircle2, Clock, PlayCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { duracion, precioTexto } from '@/lib/util';
import monograma from '@/assets/monograma-blanco.svg';

export interface CursoLista {
  id: string;
  slug: string;
  titulo: string;
  descripcion_corta: string;
  portada_url: string | null;
  docente: string;
  nivel: string;
  horas: number;
  es_gratis: boolean;
  precio_usd_centavos: number;
  precio_ars_centavos: number;
  requiere_examen: boolean;
  total_clases: number;
  minutos: number;
  inscripto?: boolean;
}

/** Portada del curso; si no tiene imagen, una placa con el monograma del estudio. */
export function Portada({ curso, className = '' }: { curso: Pick<CursoLista, 'portada_url' | 'titulo'>; className?: string }) {
  if (curso.portada_url) return <img src={curso.portada_url} alt="" loading="lazy" className={`aspect-video w-full object-cover ${className}`} />;
  return (
    <div className={`flex aspect-video w-full items-center justify-center bg-gradient-to-br from-navy-deep to-navy-medium ${className}`} aria-hidden>
      <img src={monograma} alt="" className="h-14 w-auto opacity-30" />
    </div>
  );
}

export function TarjetaCurso({ curso }: { curso: CursoLista }) {
  return (
    <Link to={curso.inscripto ? `/aprender/${curso.slug}` : `/cursos/${curso.slug}`} className="tarjeta group flex flex-col overflow-hidden transition-shadow hover:shadow-medium">
      <Portada curso={curso} />
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex items-center gap-2">
          <span className="insignia bg-muted text-navy-medium">{curso.nivel}</span>
          {curso.inscripto && <span className="insignia bg-exito/10 text-exito"><CheckCircle2 className="h-3 w-3" /> Inscripto</span>}
        </div>
        <h3 className="text-lg font-bold leading-snug group-hover:text-accent">{curso.titulo}</h3>
        <p className="mt-2 line-clamp-3 flex-1 text-sm text-muted-foreground">{curso.descripcion_corta}</p>
        <div className="mt-4 flex items-center justify-between border-t pt-4 text-sm">
          <span className="flex items-center gap-3 text-muted-foreground">
            <span className="flex items-center gap-1"><PlayCircle className="h-4 w-4" /> {curso.total_clases} {curso.total_clases === 1 ? 'clase' : 'clases'}</span>
            {curso.minutos > 0 && <span className="flex items-center gap-1"><Clock className="h-4 w-4" /> {duracion(curso.minutos)}</span>}
          </span>
          <span className={curso.es_gratis ? 'font-bold text-exito' : 'font-bold'}>{curso.es_gratis ? 'Gratis' : precioTexto(curso).split(' · ')[0]}</span>
        </div>
      </div>
    </Link>
  );
}

export default function Inicio() {
  const { datos, error, cargando } = useDatos(() => api<{ cursos: CursoLista[] }>('/cursos'));

  return (
    <>
      <section className="bg-navy-deep text-white">
        <div className="container py-14 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ice">Estudio Jurídico Marco Rossi</p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight sm:text-5xl">Formación jurídica clara, a tu ritmo y con certificado verificable.</h1>
          <p className="mt-5 max-w-2xl text-base text-white/75 sm:text-lg">Clases en video, material de estudio y un tutor que responde tus dudas sobre cada curso.</p>
          <ul className="mt-8 flex flex-col gap-3 text-sm text-white/85 sm:flex-row sm:gap-8">
            <li className="flex items-center gap-2"><PlayCircle className="h-4 w-4 text-ice" /> Clases grabadas, disponibles siempre</li>
            <li className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-ice" /> Cursos gratuitos y pagos</li>
            <li className="flex items-center gap-2"><Award className="h-4 w-4 text-ice" /> Certificado con código QR</li>
          </ul>
        </div>
      </section>

      <section className="container py-12">
        <h2 className="text-2xl font-bold">Cursos disponibles</h2>
        <div className="mt-6">
          {cargando && <Cargando />}
          {error && <Aviso>{error}</Aviso>}
          {datos && datos.cursos.length === 0 && <Vacio titulo="Todavía no hay cursos publicados">Estamos preparando los primeros. Volvé pronto.</Vacio>}
          {datos && datos.cursos.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {datos.cursos.map((c) => <TarjetaCurso key={c.id} curso={c} />)}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
