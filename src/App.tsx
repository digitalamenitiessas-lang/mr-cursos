import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Cargando } from './components/ui';
import { Privado } from './lib/sesion';
import Inicio from './pages/Inicio';
import CursoDetalle from './pages/CursoDetalle';
import { Ingresar, Registro, Recuperar, Restablecer, VerificarEmail } from './pages/Acceso';
import MisCursos from './pages/MisCursos';
import Aula from './pages/Aula';
import Examen from './pages/Examen';
import Certificados from './pages/Certificados';
import Verificar from './pages/Verificar';
import { PagoResultado, PagoSimulado } from './pages/Pago';
import Cuenta from './pages/Cuenta';
import NoEncontrada from './pages/NoEncontrada';
import Vivo from './pages/Vivo';
import Nivelacion from './pages/Nivelacion';
import BajaNovedades from './pages/BajaNovedades';
import { Arrepentimiento, Privacidad, Sorteo, Terminos } from './pages/Legales';

// El panel se carga aparte: los alumnos no lo descargan.
const Admin = lazy(() => import('./pages/admin/Admin'));
const AdminCurso = lazy(() => import('./pages/admin/AdminCurso'));
const ModoClase = lazy(() => import('./pages/admin/ModoClase'));

/** Curso al que lleva cursos.marcorossi.com.ar/ig. */
const CURSO_IG = 'ia-para-abogados-en-vivo';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Inicio />} />
        <Route path="/cursos/:slug" element={<CursoDetalle />} />
        {/* Link corto para Instagram (historias, mensajes y bio): lleva al curso en vivo con el aviso del voto. */}
        <Route path="/ig" element={<Navigate to={`/cursos/${CURSO_IG}?desde=ig`} replace />} />
        <Route path="/ingresar" element={<Ingresar />} />
        <Route path="/registro" element={<Registro />} />
        <Route path="/recuperar" element={<Recuperar />} />
        <Route path="/restablecer" element={<Restablecer />} />
        <Route path="/verificar-email" element={<VerificarEmail />} />
        <Route path="/verificar" element={<Verificar />} />
        <Route path="/verificar/:codigo" element={<Verificar />} />
        <Route path="/terminos" element={<Terminos />} />
        <Route path="/privacidad" element={<Privacidad />} />
        <Route path="/arrepentimiento" element={<Arrepentimiento />} />
        <Route path="/sorteo" element={<Sorteo />} />

        <Route path="/mis-cursos" element={<Privado><MisCursos /></Privado>} />
        <Route path="/certificados" element={<Privado><Certificados /></Privado>} />
        <Route path="/cuenta" element={<Privado><Cuenta /></Privado>} />
        <Route path="/aprender/:slug" element={<Privado><Aula /></Privado>} />
        <Route path="/aprender/:slug/clase/:claseId" element={<Privado><Aula /></Privado>} />
        <Route path="/aprender/:slug/examen" element={<Privado><Examen /></Privado>} />
        <Route path="/aprender/:slug/nivelacion" element={<Privado><Nivelacion /></Privado>} />
        <Route path="/vivo/:codigo" element={<Privado><Vivo /></Privado>} />
        <Route path="/novedades/baja/:token" element={<BajaNovedades />} />
        <Route path="/pago/resultado" element={<Privado><PagoResultado /></Privado>} />
        <Route path="/pago/simulado" element={<Privado><PagoSimulado /></Privado>} />

        <Route path="/admin" element={<Privado admin><Suspense fallback={<Cargando />}><Admin /></Suspense></Privado>} />
        <Route path="/admin/cursos/:id" element={<Privado admin><Suspense fallback={<Cargando />}><AdminCurso /></Suspense></Privado>} />
        <Route path="/admin/vivo/:id" element={<Privado admin><Suspense fallback={<Cargando />}><ModoClase /></Suspense></Privado>} />

        <Route path="*" element={<NoEncontrada />} />
      </Route>
    </Routes>
  );
}
