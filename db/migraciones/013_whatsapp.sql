-- WhatsApp del alumno (formato internacional, solo dígitos): para mandar el enlace de Zoom y los recordatorios.
alter table usuarios add column if not exists whatsapp text;
