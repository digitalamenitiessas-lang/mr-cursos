import { Link } from 'react-router-dom';

export default function NoEncontrada() {
  return (
    <div className="container py-24 text-center">
      <p className="animate-scale-in text-[9rem] font-black leading-none texto-degrade-claro">404</p>
      <h1 className="mt-2 animate-fade-in-up text-3xl font-black md:text-4xl">Esta página no existe</h1>
      <p className="mt-3 text-muted-foreground">Puede que el enlace esté mal escrito o que la página se haya movido.</p>
      <Link to="/" className="btn-primario mt-8">Ver los cursos</Link>
    </div>
  );
}
