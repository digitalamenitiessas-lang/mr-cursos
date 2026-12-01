import { Link } from 'react-router-dom';

export default function NoEncontrada() {
  return (
    <div className="container py-24 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-accent">Error 404</p>
      <h1 className="mt-2 text-3xl font-bold">Esta página no existe</h1>
      <p className="mt-3 text-muted-foreground">Puede que el enlace esté mal escrito o que la página se haya movido.</p>
      <Link to="/" className="btn-primario mt-8">Ver los cursos</Link>
    </div>
  );
}
