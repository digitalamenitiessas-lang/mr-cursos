// El enlace «Darte de baja» de los mailings: pide confirmar (los antivirus del correo abren los enlaces solos).

import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api, mensajeDe } from '@/lib/api';
import { Aviso } from '@/components/ui';

export default function BajaNovedades() {
  const { token = '' } = useParams();
  const [estado, setEstado] = useState<'pregunta' | 'baja' | 'alta'>('pregunta');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function cambiar(recibir: boolean) {
    setOcupado(true);
    setError('');
    try {
      await api(`/novedades/baja/${token}`, { body: { recibir } });
      setEstado(recibir ? 'alta' : 'baja');
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="container max-w-lg py-16">
      <div className="tarjeta p-6">
        <h1 className="text-2xl font-black leading-tight">Novedades por mail</h1>
        {estado === 'pregunta' && (
          <>
            <p className="mt-2 text-foreground/75">¿Querés dejar de recibir novedades de cursos nuevos, fechas y descuentos? Los avisos de los cursos en los que estás inscripto te siguen llegando.</p>
            <button type="button" className="btn-primario mt-5" disabled={ocupado} onClick={() => void cambiar(false)}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Sí, darme de baja</button>
          </>
        )}
        {estado === 'baja' && (
          <>
            <p className="mt-2 text-foreground/75">Listo, no te vamos a mandar más novedades.</p>
            <button type="button" className="mt-4 text-sm font-bold text-accent" disabled={ocupado} onClick={() => void cambiar(true)}>Me equivoqué, quiero seguir recibiéndolas</button>
          </>
        )}
        {estado === 'alta' && <p className="mt-2 text-foreground/75">Listo, vas a seguir recibiendo las novedades.</p>}
        {error && <Aviso className="mt-4">{error}</Aviso>}
      </div>
    </div>
  );
}
