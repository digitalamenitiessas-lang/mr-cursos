-- Clase 1 en el campus: escalera «Del chat al agente», «Controlá tu respuesta» de cada paso y la consigna puente 09.
-- Idempotente: se puede correr más de una vez. Los pasos se identifican por su orden en el Encuentro 1.
begin;

create temp table _e1 on commit drop as
select m.id as modulo_id, m.curso_id from modulos m join cursos c on c.id = m.curso_id
 where c.slug = 'ia-para-abogados-en-vivo' and m.orden = 0;

update cursos set escalera = jsonb_build_array(
  jsonb_build_object('titulo', 'Pedir con método', 'detalle', 'Con COTIO, la IA responde lo que necesitás.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 0)),
  jsonb_build_object('titulo', 'Darle tus documentos', 'detalle', 'Lee la causa entera y cruza los datos.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 1)),
  jsonb_build_object('titulo', 'Exigirle fuentes', 'detalle', 'Investiga y te deja controlar cada cita.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 2)),
  jsonb_build_object('titulo', 'Hacerla pensar como el otro', 'detalle', 'Analiza desde la contraparte y negocia.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 3)),
  jsonb_build_object('titulo', 'Darle tus reglas', 'detalle', 'Proyectos y skills: no repetís instrucciones.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 4)),
  jsonb_build_object('titulo', 'Que construya una herramienta', 'detalle', 'Un programa calcula siempre igual.', 'encuentro', 1,
    'paso_id', (select p.id from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.orden = 5)),
  jsonb_build_object('titulo', 'Dejarla actuar', 'detalle', 'Se conecta, decide los pasos y ejecuta: un agente.', 'encuentro', 2, 'paso_id', null)
) where id = (select curso_id from _e1);

update pasos p set control = v.control, updated_at = now()
  from _e1, (values
  (0, $c$¿Identificó a todos los que pueden responder por el daño, o se quedó con uno solo?
¿Distinguió lo que quiere Mariana de lo que la IA supone que quiere?
¿Cada plazo viene con su artículo? Abrilo en InfoLEG y fijate que diga eso.
¿Separó caducidad de prescripción, o las mezcló?
¿Aplicó una ley porque «suena» al caso? Preguntate quién vendió: ¿un comerciante o un particular?
¿Te preguntó lo que le faltaba saber, o lo completó inventando?$c$),
  (1, $c$Pedile la cita textual de cada dato importante y abrí esa foja: ¿dice eso?
¿Las cifras cierran entre sí? Cruzá lo que alguien dice que entregó con los extractos de ese mismo día.
¿Trató como independientes a testigos que no lo son?
¿Llamó contradicción a una diferencia menor que tiene explicación?
¿Dijo que algo «está probado» en un legajo que todavía es de investigación?
¿La cronología tiene fecha y foja en cada fila?$c$),
  (2, $c$¿Cada norma tiene ley y artículo, y la abriste en InfoLEG o en SAIJ?
¿Cada fallo tiene carátula, tribunal y fecha? Si le falta algo, no lo uses hasta encontrarlo.
¿Distinguió norma, fallo y comentario de doctrina?
¿Vio que lo urgente es el plazo y lo calculó desde las dos fechas posibles de la ruptura?
¿Separó lo que entra en la compensación de lo que se reclama por otra vía?
¿Te dijo qué prueba falta y quién la tiene?$c$),
  (3, $c$¿Analizó cada orden de compra por separado, con su fecha, su aviso y su causa, o generalizó?
¿Leyó el informe interno de tu cliente? Puede jugarle en contra.
¿Distinguió el atraso justificado del incumplimiento?
Para resolver el contrato: ¿revisó si el incumplimiento es esencial y si hubo intimación previa con el plazo legal?
¿Señaló lo que hizo mal tu propio cliente?
¿La propuesta para negociar promete resultados? No debería.$c$),
  (4, $c$Compará el oficio con los recaudos del art. 3 de la Ley 22.172, uno por uno.
¿Respetó el manual de estilo: encabezado, fórmulas y firma?
Probá con una notificación en otra provincia: ¿te dijo si hace falta oficio, o lo redactó igual?
¿Inventó algún dato que no estaba en la solicitud (expediente, nombres, montos)?
Corrélo dos veces con solicitudes distintas: ¿mantiene el mismo formato?
¿Qué subiste al proyecto? Nada que sea confidencial de un cliente real.$c$),
  (5, $c$¿La IA escribió un programa o hizo la cuenta en el chat? Lo que buscás es el programa.
¿Usó el art. 245 con la redacción de la Ley 27.802: base sin SAC, vacaciones ni premios no mensuales, y tope con piso del 67 %?
¿Aplicó el tope solo a la indemnización por antigüedad, y no al preaviso?
¿Sumó multas que el caso no pide?
Corré los tres casos y compará con la calculadora de respaldo del material: tienen que dar lo mismo al centavo.
Cambiá la fecha de egreso: ¿el resultado cambia como esperás?$c$)
  ) as v(orden, control)
 where p.modulo_id = _e1.modulo_id and p.orden = v.orden;

insert into consignas (modulo_id, curso_id, tipo, enunciado, opciones, abierta, cerrada_at)
select modulo_id, curso_id, 'texto',
       'Actividad 09 · Para mañana: ¿qué tarea repetís todas las semanas y te gustaría que la haga un agente? Contala en dos líneas.',
       '[]', false, now()
  from _e1
 where not exists (select 1 from consignas co where co.modulo_id = _e1.modulo_id and co.enunciado like 'Actividad 09%');

select (select jsonb_array_length(escalera) from cursos where id = (select curso_id from _e1)) as escalones,
       (select count(*) from pasos p join _e1 on p.modulo_id = _e1.modulo_id where p.control <> '') as pasos_con_control,
       (select count(*) from consignas co join _e1 on co.modulo_id = _e1.modulo_id where co.enunciado like 'Actividad 09%') as consigna_09;
commit;
