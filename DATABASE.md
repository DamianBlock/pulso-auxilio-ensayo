# Base de datos · DaleGo

## Estado de la integración

El adaptador local funciona con Node 24.15 y `node:sqlite`. La demostración usa memoria. Para conservar operaciones de desarrollo, usá `DB_FILE` con un archivo privado, fuera de rutas compartidas, sincronizadas o servidas por HTTP. Por defecto se usa `data/auxilio.sqlite`. Una instancia por archivo. El modo local no cifra los datos en disco.

Si `DATABASE_URL` tiene un valor, `openDb` selecciona PostgreSQL. Una conexión fallida detiene el inicio para impedir que una base vacía sustituya a la esperada. El adaptador PostgreSQL, sus migraciones y la prueba de integración están escritos. Falta probarlos en un servidor PostgreSQL con PostGIS y el controlador `pg` instalado. La prueba local con SQLite no certifica esa conexión. El cambio de motor requiere una base nueva o una transferencia de datos planificada. La aplicación no importa automáticamente una base SQLite existente.

## Modelo de datos

| Relación | Responsabilidad e integridad |
| --- | --- |
| `users`, `sessions` | Identidad por celular normalizado único, rol, resumen de contraseña y vencimiento UTC de la sesión. La sesión guarda el resumen del token. |
| `zones` | Localidad única dentro de país, provincia y departamento. Centro, radio positivo y activación. |
| `providers` | Ficha de prestador con centro, radio de trabajo, servicios, vehículos atendidos (`vehicle_types`), medio de llegada (`transport`), horario, disponibilidad y aprobación. |
| `settings` | Una fila `main` para las reglas vigentes. Debe quedar al menos un medio de pago activo. |
| `settings_history` | Copia de cada versión comercial registrada desde la migración 002. Clave `updated_at`. Autor `actor_id` vinculado a `users` o nulo para la versión de partida. |
| `subscriptions` | Condiciones originales del alta. El prestador las consulta en su propia cuenta. El registro no realiza débitos bancarios. |
| `exemptions` | Evidencia por pareja prestador–conductor. La aprobación se consulta en el canal personal. |
| `jobs` | Pedido, origen, ubicación, servicio, tipo de vehículo (`vehicle_type`), conductor, estado y selección. Asignar requiere prestador y oferta del mismo pedido. |
| `job_requests` | Clave primaria `(driver_id, request_id)` y un único vínculo por `job_id`. La referencia compuesta a `jobs(id, driver_id)` exige que el pedido pertenezca al conductor. |
| `quotes` | Desglose, demora, nota y copia del medio de llegada al cotizar (`transport`). Máximo una oferta por prestador y pedido. |
| `contracts` | Una contratación por pedido. Se conservan el desglose elegido por referencia, las condiciones en JSON, base, total, comisión y medio de pago. |
| `events`, `messages` | Historial de estados y conversación con actor, fecha y pedido. |
| `reviews`, `incidents` | Máximo una calificación de 1 a 5 por pedido. Incidencias con resolución nula mientras permanecen abiertas. |
| `ledger` | Un cargo por pedido terminado. La referencia compuesta exige el prestador y la comisión del contrato. Los pagos parciales o totales llevan importe negativo y `job_id` nulo. |
| `audit` | Registro de acciones administrativas, responsable y fecha. |
| `schema_versions` | Orden y fecha de las migraciones aplicadas. |

Los identificadores de negocio son UUID representados como texto. Las marcas de tiempo se escriben en ISO 8601 UTC con milisegundos y sufijo `Z`. La conversión a hora de Tucumán se realiza al presentar los datos. Los campos `terms` y `services` contienen JSON serializado como texto para ambos motores. El servidor valida campos y roles. El acceso directo desde navegadores o clientes móviles a la base queda fuera del diseño.

Los importes se expresan en centavos de ARS. Se usan enteros de 64 bits y un límite de intercambio de 9.007.199.254.740.991 centavos por cantidad, correspondiente a la máxima precisión entera segura de JavaScript. Las tasas usan puntos básicos. Los cálculos monetarios están en `src/money.mjs`. Los agregados monetarios que excedan el rango admitido deben revisarse antes de mostrarse en la API. El adaptador evita conversiones silenciosas a un entero impreciso.

Los disparadores rechazan cambios y borrados de contratos, condiciones de alta, movimientos, auditoría, versiones comerciales y claves de reintento. Se bloquea también la edición de la oferta ya contratada. Los roles de administración de la base conservan privilegios excepcionales. Antes del piloto, separar esos roles, definir retención de evidencia y probar la restauración.

## Migraciones y operación

El adaptador aplica en orden las versiones pendientes dentro de una transacción. Cada versión carga el SQL común y el complemento del motor. Para SQLite adapta `BIGINT` y `DOUBLE PRECISION`, activa las sentencias con marca `-- @sqlite` y aplica `STRICT` a tablas con cierre en una línea `);`. Se usan claves foráneas, disparadores recursivos, WAL en disco y sincronización completa. El complemento `db/001-postgis.sql` crea el índice espacial, la referencia circular con presupuestos y los disparadores iniciales para PostgreSQL.

[La migración 002](db/002.sql) agrega el índice único `jobs_owner`, las claves de reintento y el historial comercial. Sus complementos para [SQLite](db/002-sqlite.sql) y [PostgreSQL](db/002-postgis.sql) protegen las nuevas filas. Al actualizar desde 001, se copia la fila vigente de `settings` con su fecha original y autor nulo. En una base vacía, el arranque de la aplicación registra la primera versión junto con la configuración inicial. Se conservan los contratos y las altas existentes. No se infieren versiones previas ni se asignan claves a pedidos anteriores.

[La migración 003](db/003.sql) conserva los pedidos y las propuestas anteriores con tipo o medio de llegada `unspecified`. Las fichas existentes reciben `["car"]` como vehículos atendidos y `unspecified` como movilidad. En la búsqueda, los pedidos antiguos siguen disponibles para quienes atienden autos. La aplicación exige declarar el medio de llegada antes de agregar motos o service a domicilio.

Los complementos de [SQLite](db/003-sqlite.sql) y [PostgreSQL](db/003-postgis.sql) impiden modificar el tipo del pedido y la movilidad guardada en cada presupuesto. La ficha del prestador se puede editar bajo las reglas de aprobación. La migración no modifica contratos, claves de reintento ni movimientos.

Cada cambio administrativo confirmado actualiza `settings`, inserta la versión completa en `settings_history` y deja constancia en `audit` en la misma transacción. El servidor asigna un `updated_at` al menos un milisegundo posterior al anterior, aun si se repite o retrocede el reloj. Si el cliente envía `expected_updated_at`, primero se compara con la versión vigente. Una discrepancia impide la escritura. Las nuevas fechas de fin de promoción se normalizan a UTC con milisegundos y sufijo `Z`. Una cadena vacía desactiva la promoción.

Al crear un pedido con `request_id`, la aplicación guarda el UUID v4 en minúsculas, el pedido y su primer evento dentro de la misma transacción. Repetir esa clave con la misma cuenta y los mismos datos normalizados recupera el pedido original. Un conflicto de datos se rechaza. Las claves se conservan sin vencimiento automático y por separado de las vistas del pedido. Sin clave, cada alta válida crea un registro independiente.

Al agregar una migración, conservá los scripts ya publicados. Agregá la siguiente versión a `migrations` de `src/db.mjs` y sumá los tres archivos con el mismo número de versión, aunque un complemento quede vacío. Verificá tanto instalación limpia como actualización y reinicio en cada motor. Un orden desconocido en `schema_versions` detiene el inicio. No hay reversión automática de cambios ya confirmados. Tomá una copia y practicá una restauración antes de migrar.

Las consultas usan `get`, `all` y `run` con marcadores `?` y parámetros separados. Reservá `get` y `all` para lectura. Usá `await db.transaction(async tx => { ... })` para mutaciones compuestas. Dentro del callback, esperá cada operación de `tx` y evitá usar el objeto externo. El adaptador PostgreSQL traduce los marcadores fuera de cadenas y comentarios. Reservá las consultas con bloques SQL de dólar y operadores JSON de signo de interrogación para migraciones.

SQLite encola lecturas y escrituras y usa `BEGIN IMMEDIATE` en cada transacción. PostgreSQL utiliza una única conexión por transacción y el bloqueo transaccional `pg_advisory_xact_lock(705114, 1)` en aislamiento `READ COMMITTED`. Las escrituras de instancias que usen este adaptador se serializan. Las lecturas externas a una transacción ven los datos confirmados de cada consulta. El tiempo máximo de espera del bloqueo es de 10 segundos. Antes de una expansión regional, medir la cola y reemplazar el bloqueo global por controles por pedido, prestador o configuración. Probar concurrencia y reconciliación de saldos al hacer ese cambio.

## Distancias y cobertura

Las coordenadas se guardan en grados WGS84. Los formularios y `nearby(lat, lon)` reciben latitud y longitud en ese orden. PostGIS recibe primero longitud y luego latitud al formar el punto. La consulta usa `geography`, índice GiST, radio máximo como filtro preliminar y `ST_DWithin` con radio individual convertido de kilómetros a metros. Se usa cálculo esférico para aproximar el algoritmo de Haversine de SQLite y del listado. La proximidad representa distancia en línea recta. El prestador indica la demora, sin cálculo de rutas ni tránsito.

`nearby` devuelve exclusivamente identificadores dentro de radio. El módulo de pedidos aplica disponibilidad, coincidencia de servicio, canal, aprobación y localidad activa. La vista de trabajos del prestador evalúa cada candidato contra su propio perfil. Antes de ampliar el volumen, llevar la selección de esa lista a SQL espacial y medir con `EXPLAIN (ANALYZE, BUFFERS)` en un entorno de pruebas.

## PostgreSQL y PostGIS en un entorno autorizado

1. Creá una base exclusiva con PostGIS disponible. Un operador con permisos debe habilitar la extensión una vez con `CREATE EXTENSION IF NOT EXISTS postgis` y comprobar `SELECT postgis_full_version()`. La aplicación no instala extensiones.
2. Instalá el controlador con `npm install --no-save pg@8` en un entorno con acceso al registro. Antes de un despliegue reproducible, fijá y revisá la versión exacta y su archivo de bloqueo.
3. Proporcioná `DATABASE_URL` mediante un gestor de secretos. Para una conexión remota, verificá identidad del servidor y cadena de confianza con `sslmode=verify-full` y la CA correspondiente. Evitá mezclar opciones TLS de la URL y el objeto de configuración. La conexión usa la URL directamente.
4. Con el rol de migración y `DATABASE_URL` ya definido, ejecutá `node --input-type=module -e "import {openDb} from './src/db.mjs'; if (!process.env.DATABASE_URL) throw Error('Falta DATABASE_URL'); await (await openDb()).close()"`. Requiere capacidad de crear tablas, índices, funciones y disparadores en el esquema de la aplicación. Asegurá que el esquema de la aplicación y el de PostGIS estén visibles en un `search_path` de confianza.
5. Para operar, usá otro rol con acceso al esquema, lectura de versiones y privilegios DML mínimos. Debe poder leer las tablas, insertar datos de negocio, modificar fichas, configuración, zonas, pedidos, exenciones e incidencias y eliminar sesiones. Para `settings_history` y `job_requests` alcanzan `SELECT` e `INSERT`. Evitá permisos de cambio de esquema o truncado para ese rol. Repetí la migración con el rol adecuado antes de cada actualización.
6. Verificá un flujo completo en un entorno aislado antes de usar datos de clientes. Revisá latencia, límites de conexiones, autorización, restauración y saldos. La suite HTTP estándar usa SQLite.

## Pruebas y recuperación

Ejecutá `node --test --test-isolation=none test/db.test.mjs test/terms.test.mjs test/retries.test.mjs`. Se cubren actualización de SQLite de 001 y 002 a 003, reinicio, historial, concurrencia, reintentos, enteros exactos, integridad referencial, restricciones contables, instantáneas, radio, aislamiento y reversión ante fallo. Para incorporar la prueba opcional de PostgreSQL, definí `PULSO_TEST_DATABASE_URL` con una conexión a localhost sin parámetros y nombre de base `pulso_test_` seguido de un sufijo alfanumérico en minúsculas. El servidor debe tener PostGIS habilitado. La prueba aplica las migraciones en esa base descartable y revierte los datos de ejemplo. Nunca usa `DATABASE_URL` para elegir el destino de prueba.

Para SQLite, conservá una copia consistente con `VACUUM INTO` en una ruta privada nueva. Comprobá `PRAGMA integrity_check` y `PRAGMA foreign_key_check` sobre la copia recuperada. El archivo principal aislado puede excluir cambios confirmados que todavía residen en el WAL. En PostgreSQL, definí copias administradas con recuperación a un instante y complementalas con exportaciones lógicas `pg_dump -Fc`. Ensayá `pg_restore` en otra base vacía, con PostGIS disponible. Compará cantidad de pedidos y contratos, balance por prestador y último evento antes de habilitar escrituras. Protegé ubicación, teléfonos, mensajes, sesiones y credenciales en todas las copias.

## Referencias técnicas

- [PostGIS y distancias con ST_DWithin](https://postgis.net/docs/ST_DWithin.html)
- [Transacciones con node-postgres](https://node-postgres.com/features/transactions)
- [TLS con node-postgres](https://node-postgres.com/features/ssl)
- [Bloqueos transaccionales en PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Tipos estrictos en SQLite](https://www.sqlite.org/stricttables.html)
- [Copias consistentes con VACUUM INTO](https://www.sqlite.org/lang_vacuum.html)
- [Exportación lógica con pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)
