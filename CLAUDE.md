# CLAUDE.md — Plataforma de cursos del Estudio Marco Rossi

Contexto para Claude Code. Lo que es para personas está en `README.md`.

## Stack en una línea

Vite + React 18 + TS + Tailwind 3 (estático) · servidor Node 22 sobre `node:http` compilado con esbuild · PostgreSQL 17 ·
Caddy + systemd en la VPS. Mismo esquema que `webabogado-produccion` (marcorossi-web).

## Layout

- `server/` — API. `http.ts` (enrutador, sesión, topes), `auth.ts`, `cursos.ts` (catálogo, aula, examen), `pagos.ts`,
  `certificados.ts`, `ia.ts`, `admin.ts`, `semilla.ts` (datos demo, solo desarrollo).
- `db/migraciones/NNN_nombre.sql` — se aplican en orden al arrancar. Nunca editar una ya aplicada: agregar otra.
- `src/` — frontend. `lib/api.ts` es el único punto de entrada a la API; `lib/sesion.tsx` la sesión y los guardas.
- `deploy/` — unidad de systemd y bloque de Caddy. `scripts/deploy-vps.sh` publica.

## Convenciones que no hay que romper

- **Marca**: logos, favicon y colores salen solo del manual de marca del estudio. Nada de assets de plataformas generadoras.
- **Español argentino** en código de dominio y en la interfaz: `curso`, `clase`, `inscripcion`, `pago`, `certificado`. No traducir.
- **Rutas**: se declaran con `ruta(metodo, camino, { acceso, limite }, manejador)`. `acceso` es `publico` (por defecto),
  `usuario`, `verificado` o `admin`. El permiso real se controla en el servidor; el frontend solo redirige.
- **Videos y material**: `youtube_id`, `material`, `resumen` y `transcripcion` solo se devuelven en `/api/aprender/*`
  (inscripción activa) y `/api/admin/*`. Las rutas públicas no los exponen: hay pruebas en `scripts/prueba-e2e.mjs` que lo controlan.
- **Pagos**: nunca acreditar con datos que manda el navegador. Todo pasa por `acreditar()` en `pagos.ts`, después de
  consultar al proveedor y comparar monto y moneda. Tiene que seguir siendo idempotente (webhook y vuelta del alumno compiten).
- **Pago simulado**: solo existe con `NODE_ENV` distinto de `production`. No sacarle ese candado.
- **Acceso de prueba** (`ACCESO_DEMO=1`): `/api/auth/demo` abre sesión en dos cuentas compartidas sin contraseña.
  Es para la etapa de pruebas y funciona también en producción a pedido del estudio. No ampliarle permisos: las cuentas
  `@cursos.demo` no modifican su perfil ni a otros usuarios. Se apaga con `ACCESO_DEMO=0` antes del lanzamiento.
- **IA**: toda llamada a OpenRouter va por `pedirIA()` en `ia.ts` (tope de entrada y registro en `ia_uso`). Lo que
  genera la IA para el panel es una propuesta: no se guarda sin que alguien lo revise.
- **Certificados**: `nombre_alumno` y `titulo_curso` son una foto del momento de emisión; no actualizarlos.
- **Caja de herramientas** (`herramientas`): es de cada alumno; toda consulta filtra por `usuario_id`. Las revisiones
  del tutor (`revisar_pedido`) cuentan para el mismo tope diario que el tutor.
- **Secretos**: `.env.local` en desarrollo, `/etc/mr-cursos/app.env` en la VPS. Nunca en el repo ni en el bundle del navegador.

## Antes de dar algo por terminado

`npm run typecheck`, y con `npm run dev` corriendo, `npm run test:e2e` (tiene que terminar en «Todo en orden»).

## VPS

Compartida con otros sistemas (Caddy, PostgreSQL 17, Node 22 en `/opt/node22`). No tocar servicios, bases ni bloques de
Caddy ajenos. Puerto de este servicio: 3170.
