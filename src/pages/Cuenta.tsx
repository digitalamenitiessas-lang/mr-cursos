import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Campo } from '@/components/ui';

export default function Cuenta() {
  const { usuario, recargar } = useSesion();
  const [perfil, setPerfil] = useState({ nombre: usuario!.nombre, apellido: usuario!.apellido, pais: usuario!.pais ?? '', whatsapp: usuario!.whatsapp ? `+${usuario!.whatsapp}` : '', recordatorios: usuario!.recordatorios ?? true, novedades: usuario!.novedades ?? true });
  const [claves, setClaves] = useState({ actual: '', nueva: '' });
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function guardarPerfil(e: FormEvent) {
    e.preventDefault();
    setOcupado('perfil');
    try {
      await api('/auth/perfil', { metodo: 'PATCH', body: perfil });
      await recargar();
      toast.success('Datos guardados.');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(null);
    }
  }

  async function cambiarClave(e: FormEvent) {
    e.preventDefault();
    setOcupado('clave');
    try {
      await api('/auth/password', { body: claves });
      setClaves({ actual: '', nueva: '' });
      toast.success('Contraseña cambiada. Cerramos tus otras sesiones.');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="container max-w-2xl space-y-6 py-10">
      <h1 className="text-2xl font-bold">Mi cuenta</h1>

      <form onSubmit={guardarPerfil} className="tarjeta space-y-4 p-6">
        <h2 className="font-bold">Datos personales</h2>
        <Campo rotulo="Email"><input className="campo" value={usuario!.email} disabled /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nombre"><input className="campo" required minLength={2} value={perfil.nombre} onChange={(e) => setPerfil({ ...perfil, nombre: e.target.value })} /></Campo>
          <Campo rotulo="Apellido"><input className="campo" required minLength={2} value={perfil.apellido} onChange={(e) => setPerfil({ ...perfil, apellido: e.target.value })} /></Campo>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">Así van a figurar en los certificados que se emitan de ahora en más. Los ya emitidos no cambian.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="País"><input className="campo" value={perfil.pais} onChange={(e) => setPerfil({ ...perfil, pais: e.target.value })} /></Campo>
          <Campo rotulo="WhatsApp" ayuda="Para el enlace de Zoom y los recordatorios de los cursos en vivo."><input className="campo" type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej.: 381 555 1234" value={perfil.whatsapp} onChange={(e) => setPerfil({ ...perfil, whatsapp: e.target.value })} /></Campo>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={perfil.recordatorios} onChange={(e) => setPerfil({ ...perfil, recordatorios: e.target.checked })} />
          <span>Avisarme por mail si dejo un curso sin terminar, con la clase donde quedé.</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={perfil.novedades} onChange={(e) => setPerfil({ ...perfil, novedades: e.target.checked })} />
          <span>Recibir por mail las novedades: cursos nuevos, fechas y descuentos.</span>
        </label>
        <button className="btn-primario" disabled={ocupado === 'perfil'}>{ocupado === 'perfil' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      </form>

      <form onSubmit={cambiarClave} className="tarjeta space-y-4 p-6">
        <h2 className="font-bold">Contraseña</h2>
        <Campo rotulo="Contraseña actual"><input className="campo" type="password" autoComplete="current-password" required value={claves.actual} onChange={(e) => setClaves({ ...claves, actual: e.target.value })} /></Campo>
        <Campo rotulo="Contraseña nueva" ayuda="Al menos 8 caracteres."><input className="campo" type="password" autoComplete="new-password" required minLength={8} value={claves.nueva} onChange={(e) => setClaves({ ...claves, nueva: e.target.value })} /></Campo>
        <button className="btn-primario" disabled={ocupado === 'clave'}>{ocupado === 'clave' && <Loader2 className="h-4 w-4 animate-spin" />} Cambiar contraseña</button>
      </form>
    </div>
  );
}
