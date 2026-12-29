# DaleGo Piloto | Preparación de la migración 009

**Actualizado para 1.0.0-pilot.15.** A continuación de 009, aplicar [010.sql](db/010.sql) y [010-postgis.sql](db/010-postgis.sql) en la misma transacción del propietario. Registrar 010 en schema_versions. SQLite usa [010-sqlite.sql](db/010-sqlite.sql). No copiar ejemplos en el piloto persistente.

Retirar permisos predeterminados excesivos solo sobre los objetos nuevos. En las siete tablas workshop_* dar lectura e inserción al rol de ejecución. Autorizar UPDATE exclusivamente en workshop_clients (revision, name, phone, vehicle, notes, origin), workshop_reminders (revision, client_id, title, due_date, done), workshop_cards (revision, alias, description, hours, zone, token, revised_at) y workshop_inquiries (status, client_id). Las versiones de trabajos, gastos y constancias de reintento se mantienen inmutables.

## Antes del ensayo

1. Usar una base aislada con el esquema 008, roles equivalentes y datos sintéticos. Crear una copia recuperable y comprobar que el identificador de entorno sea el esperado. Aplicar el [protocolo de recuperación](ENSAYO-RECUPERACION.md).
2. El usuario de ejecución del piloto carece de permisos para crear tablas. El propietario del esquema aplica en una sola transacción [009.sql](db/009.sql), [009-postgis.sql](db/009-postgis.sql), los permisos específicos y la fila de la versión 009 en `schema_versions` con fecha UTC, en ese orden. La función `pulso_append_only` debe existir por las migraciones anteriores. SQLite usa [009-sqlite.sql](db/009-sqlite.sql) para las pruebas.
3. Revisar los privilegios heredados. Permitir al rol de aplicación SELECT e INSERT en `prospect_permissions`, `privacy_requests`, `privacy_replies`, `job_additions` y `addition_decisions`. Quitar privilegios de modificación, borrado y truncado sobre esos objetos nuevos si los otorgan las reglas del entorno. Dar solo SELECT en `effective_contracts` y `effective_ledger`. Mantener los permisos preexistentes sobre las columnas de seguimiento de `prospects`.
4. Verificar que las fichas previas no adquieran autorización comercial por el solo hecho de tener número de teléfono. Comparar cantidad de cuentas, contratos, acuerdos, movimientos, saldos y versiones de aceptación antes y después.

## Pruebas con el rol de aplicación

- Las peticiones de privacidad de una cuenta se leen por `GET /api/pilot/privacy` y se registran por POST con `request_type`. Repetir el mismo tipo sin respuesta devuelve la referencia pendiente. El titular usa `/api/admin/privacy` y responde por POST con `request_id` y `reply`. Probar el rechazo de cuentas ajenas, respuestas repetidas y sesiones vencidas.
- `POST /api/admin/captacion` admite una decisión opcional `contact` junto con la revisión de seguimiento. Comprobar que solo el titular pueda registrarla, que una revisión obsoleta no pise otra y que retirar el permiso desactive los accesos. Probar con un doble de la API sin llamadas ni chats.
- `POST /api/jobs/:id/additions` admite una propuesta del prestador asignado o una decisión de su cliente en las etapas de llegada y trabajo. Repetir una propuesta con el mismo identificador y una decisión con el mismo sentido no debe duplicar registros. Enviar dos decisiones contrarias en paralelo y comprobar que solo se guarde una.
- El presupuesto de origen sigue en `contracts`. El cargo base de cierre se conserva en `ledger`. Las diferencias de comisión aprobadas están en `addition_decisions`. Para conciliar importes del piloto usar `effective_contracts` y `effective_ledger` sin volver a sumar las diferencias. Comparar las vistas con el detalle de la cuenta, métricas y PDF. Confirmar exención, rechazo, cancelación, importes grandes y pago parcial simulado.
- Probar que UPDATE y DELETE sobre constancias inmutables fallen. Revisar que los registros técnicos no incluyan datos de contacto, texto de respuestas, claves ni coordenadas.

## Compatibilidad y recuperación

La versión 008 del código rechaza al arrancar una base marcada 009. Planificar la transición coordinada con el titular y evitar nuevas escrituras durante el cambio. Volver solo al código anterior deja el servicio incompatible. Mantener la copia anterior aislada, conservar cualquier cambio posterior y decidir con el responsable cómo reconciliarlo antes de recuperar. No eliminar filas de versiones, acuerdos ni movimientos para forzar un arranque.

Documentar ambiente, fecha, controles, resultado y límites en [PROJECT_STATUS.md](PROJECT_STATUS.md).
