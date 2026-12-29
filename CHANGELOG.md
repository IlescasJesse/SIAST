# Changelog

Versiones generadas automáticamente al hacer push (ver VERSIONADO.md). Las entradas anteriores al versionado automático (hasta la primera versión de abajo) son un resumen.

## v1.25.0 — 2026-12-29 · MENOR

- Permitir que el Administrador suba el límite de solicitudes activas al personal de honorarios (Honorarios) — Jesse Ilescas (`c1eb4ee`)

## v1.24.0 — 2026-12-29 · MENOR

- Permitir que el Administrador suba el límite de solicitudes activas por empleado (Admin SIRH) — Jesse Ilescas (`c0a7e15`)

## v1.23.1 — 2026-12-15 · ARREGLO

- Mostrar cada correo en su renglón con etiqueta Institucional o Personal, sin repetidos, y ensanchar la columna de correo (Honorarios) — Jesse Ilescas (`59ecc31`)

## v1.23.0 — 2026-12-15 · MENOR

- Actualizar la prueba de preguntas guía de Equipos a las nuevas opciones de Impresora (tests) — Jesse Ilescas (`3433ca6`)
- Guardar las notificaciones 30 días y agruparlas por Hoy, Ayer, día y semanas (Notificaciones) — Jesse Ilescas (`12fbe8f`)

## v1.22.3 — 2026-12-15 · ARREGLO

- Corregir filas que desaparecían al pasar el mouse en las tablas de eficiencia y rendimiento (Métricas) — Jesse Ilescas (`a12c46d`)

## v1.22.2 — 2026-12-15 · ARREGLO

- Mover el botón Agregar personal de honorarios a la esquina superior derecha (Honorarios) — Jesse Ilescas (`a12a5eb`)

## v1.22.1 — 2026-12-15 · ARREGLO

- Mover el registro de honorarios a una ventana con botón Agregar personal de honorarios (Honorarios) — Jesse Ilescas (`e5db9a1`)

## v1.22.0 — 2026-12-15 · MENOR

- Precargar nombre, puesto, ubicación y extensión del empleado al escribir su RFC (Nueva solicitud) — Jesse Ilescas (`9942c8f`)

## v1.21.2 — 2026-12-15 · ARREGLO

- Reunir ubicación, extensión y horario en Información del solicitante y compactar el formulario para verlo sin scroll (Nueva solicitud) — Jesse Ilescas (`a1b8625`)

## v1.21.1 — 2026-12-15 · ARREGLO

- Poner Impresora, Escáner y Multifuncional en la primera pregunta guía y mover la Ubicación a la tarjeta del solicitante (Nueva solicitud) — Jesse Ilescas (`c0b1675`)

## v1.21.0 — 2026-12-15 · MENOR

- Distinguir Impresora, Escáner o Multifuncional en las preguntas guía de Equipos y ofrecer solo las fallas que tiene cada equipo (Nueva solicitud) — Jesse Ilescas (`c68e909`)

## v1.20.2 — 2026-12-10 · ARREGLO

- Pedir confirmar identidad al restablecer contraseña de dominio y verificación en 2 pasos, y desactivar Desarrollo de aplicación duplicado en Equipos (procesos) — Jesse Ilescas (`45fc332`)

## v1.20.1 — 2026-12-10 · ARREGLO

- Pasar Cuenta de dominio al área Redes (migración, seed) — Jesse Ilescas (`e1e816d`)
- Reordenar los temas de Tecnologías en Nueva solicitud (Equipos, Red, Correo, Dominio, Telefonía, Sistemas, Portales) — Jesse Ilescas (`73f3bf0`)

## v1.20.0 — 2026-12-10 · MENOR

- Agregar Telefonía / Conmutador, tipos de dominio y preguntas guía de Equipos con revisión (Nueva solicitud, procesos) — Jesse Ilescas (`a441371`)

## v1.19.0 — 2026-12-10 · MENOR

- Preguntar cómo se conecta el equipo (cable o WiFi) en solicitudes de Red e Internet (Nueva solicitud, Detalle) — Jesse Ilescas (`2b84e30`)

## v1.18.2 — 2026-12-10 · ARREGLO

- Corregir las pruebas de alta de solicitudes que fallaban por la extensión obligatoria y agregar pruebas de descripción y categorías desactivadas (pruebas API) — Jesse Ilescas (`815419e`)

## v1.18.1 — 2026-12-10 · ARREGLO

- Desactivar las categorías Servicios Generales y Recursos Materiales para solicitudes nuevas (Nueva solicitud, Detalle, API) — Jesse Ilescas (`c92d259`)

## v1.18.0 — 2026-12-10 · MENOR

- Agregar el tema Portales Web (Secretaría de Finanzas y Transparencia) atendido por TI (Nueva solicitud, procesos) — Jesse Ilescas (`91a31db`)

## v1.17.2 — 2026-12-10 · ARREGLO

- Subir el límite de adjuntos a 20 MB por archivo y mostrar formatos permitidos (Adjuntos) — Jesse Ilescas (`c205067`)
- Ampliar la descripción de las solicitudes a 1000 caracteres (Nueva solicitud, API) — Jesse Ilescas (`8484fb9`)

## v1.17.1 — 2026-12-10 · ARREGLO

- Corregir la tabla de honorarios que aplastaba la columna de correo en laptops (Honorarios) — Jesse Ilescas (`dfcb100`)
- Ocultar el RFC del solicitante y observadores en las solicitudes (Detalle, Nueva solicitud, lista) — Jesse Ilescas (`d0a9840`)

## v1.17.0 — 2026-12-09 · MENOR

- Agregar tipos de Correo Institucional y configurar impresora ya instalada en Equipos (Nueva solicitud, procesos) — Jesse Ilescas (`1fc2329`)

## v1.16.0 — 2026-12-09 · MENOR

- Aplicar permisos granulares en API y menú, con candados contra escalamiento y sugerencia de ubicación más estricta (Administración) — Jesse Ilescas (`6f975b6`)
- Corregir autocompletes de ubicación y de tipo de solicitud que traían áreas por cualquier parecido (SolicitudNewPage, Perfil, Honorarios) — Jesse Ilescas (`66b2b34`)

## v1.15.1 — 2026-12-08 · ARREGLO

- Corregir nombre encimado sobre la franja de la cabecera en Mi Perfil (PerfilPage) — Jesse Ilescas (`e78b5c3`)

## v1.15.0 — 2026-12-08 · MENOR

- Mostrar paso actual, área pendiente y "Devuelta de" en la columna de asignado, y opción Ver los míos (SolicitudListPage) — Jesse Ilescas (`8c3e0ed`)
- Mantener EN_PROGRESO al reasignar de área una solicitud que ya se atendía y filtro de solicitudes propias (tickets.service) — Jesse Ilescas (`ce6893a`)

## v1.14.0 — 2026-12-08 · MENOR

- Reorganizar la tabla de solicitudes con pestañas por estado, filtros por fecha y urgencia, orden y cerradas resaltadas (SolicitudListPage) — Jesse Ilescas (`b3e2c93`)
- Corregir listado de solicitudes que solo traía las 50 más antiguas: filtros, orden y paginación en el servidor (tickets.service) — Jesse Ilescas (`00b9705`)

## v1.13.0 — 2026-12-08 · MENOR

- Corregir búsqueda en autocompletes de adscripción SIRH: acentos, varias palabras y repetidos (AreasPage) — Jesse Ilescas (`927b655`)
- Agregar SEFIP y Correspondencia a Sistemas Institucionales (solicitudes y procesos) — Jesse Ilescas (`515198d`)
- Mostrar "Completar" en procesos de un solo paso en el detalle de la solicitud (SolicitudDetailPage) — Jesse Ilescas (`2efb2b8`)

## v1.12.1 — 2026-12-07 · ARREGLO

- Permitir corregir el RFC de un honorario sin solicitudes (HonorariosPage) — Jesse Ilescas (`9e5d8e8`)

## v1.12.0 — 2026-12-07 · MENOR

- Agregar buscador y edición de registros en la tabla de honorarios (HonorariosPage) — Jesse Ilescas (`9c40977`)

## v1.11.1 — 2026-12-07 · ARREGLO

- Mostrar columna de correo en la tabla de honorarios y quitar campo extra de correo institucional (HonorariosPage) — Jesse Ilescas (`00be46f`)

## v1.11.0 — 2026-12-07 · MENOR

- Agregar observadores de solicitud y menú de acciones en el detalle (SolicitudDetailPage) — Jesse Ilescas (`0428285`)
- Agregar correo institucional al registro de honorarios (HonorariosPage) — Jesse Ilescas (`93def2c`)

## v1.10.0 — 2026-12-07 · MENOR

- Pasar a Asignado al aceptar y permitir que el responsable de área atienda la solicitud (SolicitudDetailPage) — Jesse Ilescas (`20d933a`)
- Mostrar folio, asunto y estado legible en las notificaciones y ampliar el panel (NotificationCenter) — Jesse Ilescas (`ecd6139`)

## v1.9.0 — 2026-12-07 · MENOR

- Agregar reapertura por Admin, cambio de proceso y extensión obligatoria en solicitudes (SolicitudDetailPage, SolicitudNewPage) — Jesse Ilescas (`6ccd4aa`)

## v1.8.0 — 2026-12-03 · MENOR

- Ampliar perfil de staff con estadísticas, contacto editable y accesos recientes (PerfilPage) — Jesse Ilescas (`4b56baa`)

## v1.7.0 — 2026-12-03 · MENOR

- Agregar extensión, observaciones y mapa 3D al registro de honorarios — Jesse Ilescas (`9d53e05`)

## v1.6.5 — 2026-12-03 · ARREGLO

- Quitar tarjeta de info duplicada al señalar el área en el detalle de solicitud (visor 3D) — Jesse Ilescas (`e7f44c1`)

## v1.6.4 — 2026-12-03 · ARREGLO

- Desactivar en el sync a empleados que ya no están activos en la plantilla de SIRH — Jesse Ilescas (`d027f85`)

## v1.6.3 — 2026-12-03 · ARREGLO

- Distinguir nombre corregido en SIRH de identidad cruzada en el script de reconciliación — Jesse Ilescas (`2107468`)

## v1.6.2 — 2026-12-03 · ARREGLO

- Revisar teléfono ajeno en todos los casos del script de reconciliación SIRH — Jesse Ilescas (`fc1194e`)

## v1.6.1 — 2026-12-03 · ARREGLO

- Emparejar sync de SIRH por RFC y agregar script de reconciliación de nombres cruzados — Jesse Ilescas (`0925f3d`)

## v1.6.0 — 2026-12-03 · MENOR

- Permitir comentar a empleados y personal por honorarios en solicitudes — Jesse Ilescas (`a20b86f`)

## v1.5.1 — 2026-11-30 · ARREGLO

- Sincronizar desde SIRH solo empleados con status activo (1) — Jesse Ilescas (`58b4b9c`)

## v1.5.0 — 2026-11-30 · MENOR

- Permitir reasignar área en cualquier etapa y reasignar técnico en solicitudes — Jesse Ilescas (`9ec9ef7`)

## v1.4.2 — 2026-11-12 · ARREGLO

- Corregir selección de áreas en el visor 3D con touch, en vista Edificio y con Mover/Redimensionar — Jesse Ilescas (`3a37b19`)

## v1.4.1 — 2026-11-12 · ARREGLO

- Permitir seleccionar otra área en Mapa de Áreas; bloquear solo con cambios sin guardar — Jesse Ilescas (`151ebb9`)

## v1.4.0 — 2026-11-11 · MENOR

- Enfocar el área levantada en Solicitudes y bloquear las demás al editar en Mapa de Áreas — Jesse Ilescas (`5a36cb0`)

## v1.3.2 — 2026-11-11 · ARREGLO

- Forzar que el visor 3D se recargue al salir una versión nueva — Jesse Ilescas (`7278006`)

## v1.3.1 — 2026-11-11 · ARREGLO

- Corregir clic en un área del piso 2 que mandaba al piso 4 en el Mapa de Áreas — Jesse Ilescas (`5869f0b`)

## v1.3.0 — 2026-11-11 · MENOR

- Agregar prompt del monitor del servidor para avisos y novedades — Jesse Ilescas (`7bbf39b`)
- Ocultar el trabajo de los Admin en Métricas para quien no es Admin — Jesse Ilescas (`f225ac6`)
- Permitir que Admin y Mesa de Ayuda asignen solicitudes y pasos a un Admin — Jesse Ilescas (`4054753`)

## v1.2.0 — 2026-11-11 · MENOR

- Agregar horario de disponibilidad, ubicación con búsqueda y área levantada en Solicitudes — Jesse Ilescas (`d81a447`)
- Agregar vista cenital, etiquetas ocultables y área levantada al visor 3D y Mapa de Áreas — Jesse Ilescas (`f46217d`)

## v1.1.2 — 2026-11-09 · ARREGLO

- Mapa de áreas: la cámara no se mueve al seleccionar/editar y se empieza sin pendientes viejos — Jesse Ilescas (`082f572`)

## v1.1.1 — 2026-11-06 · ARREGLO

- Conservar la vista de la cámara al activar Dibujar área en el mapa de áreas — Jesse Ilescas (`a53bbed`)
- Forzar mayúsculas en el formulario de nueva área del mapa de áreas — Jesse Ilescas (`e4498f0`)

## v1.1.0 — 2026-11-03 · MENOR

- Agregar pruebas unitarias de la API con node:test — Jesse Ilescas (`5e7e72a`)
- Validar sesión en salas de tiempo real y ocultar comentarios internos al solicitante — Jesse Ilescas (`6c9f033`)
- Avisos de mantenimiento y ventana de novedades del sistema — Jesse Ilescas (`f87565b`)
- Mostrar extensión, ubicación y contacto del solicitante en el detalle de la solicitud — Jesse Ilescas (`000dc41`)
- Contar en métricas las solicitudes que resuelven Admin, Mesa de Ayuda y Responsables — Jesse Ilescas (`9b9d1ef`)
- Dibujar áreas como polígonos en el Mapa de Áreas y el visor 3D — Jesse Ilescas (`0f24e4d`)
- Adjuntar capturas y documentos a solicitudes y comentarios — Jesse Ilescas (`a226eb2`)
- Corregir lectura de empleado del SIRH: elegir el registro correcto del arreglo — Jesse Ilescas (`03326cb`)

## v1.0.2 — 2026-10-13 · ARREGLO

- Corregir visor 3D en el servidor: pedir las áreas por el mismo dominio en vez del puerto 5101 — Jesse Ilescas (`d99838a`)

## v1.0.1 — 2026-10-13 · ARREGLO

- Corregir Mapa de Áreas: mostrar en el visor 3D las áreas agregadas o dibujadas — Jesse Ilescas (`9184ad0`)

## v1.0.0 — 2026-10-12

Primera versión numerada (180 commits desde el 2026-03-25):

- Mesa de ayuda: tickets con folio, reasignación entre áreas, prioridad manual, límite de 4 tickets activos por empleado y bloqueo de solicitudes repetitivas
- Acceso de empleados por RFC con OTP y de staff con usuario y contraseña; bloqueo progresivo de IP
- Sincronización de empleados y adscripciones con SIRH (cuenta de servicio `SIAST-SERVICE`)
- Visor 3D del edificio y editor de áreas con adscripción SIRH; vista para tablet
- Organigrama, métricas de productividad, recursos, personal por honorarios y subtipos de Sistemas
