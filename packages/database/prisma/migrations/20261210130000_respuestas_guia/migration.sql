-- Respuestas a las preguntas guía de la nueva solicitud (p. ej. tipo de conexión en Red e Internet).
-- Arreglo JSON de { pregunta, respuesta } tal como se mostraron al solicitante.
ALTER TABLE `tickets` ADD COLUMN `respuestas_guia` JSON NULL;
