# Puesta en marcha y recuperación de DaleGo

La práctica local funciona sin claves ni paquetes externos. La imagen Docker, PostgreSQL con PostGIS, TLS y la restauración de respaldos requieren validación en un entorno independiente. Este procedimiento no implica que se hayan hecho un despliegue o una prueba comercial. Consultá las comprobaciones efectivas en [PROJECT_STATUS.md](PROJECT_STATUS.md).

## 1. Elegí el entorno

El [archivo de Render](render.yaml) configura únicamente el servicio de ensayo con el plan gratuito. La compilación ejecuta los controles del proyecto y la suite con datos descartables. El despliegue automático está desactivado. No se debe incluir `.env`, datos operativos o respaldos en el repositorio.

Usá Node.js 24.15.0 o una revisión compatible posterior con npm. Abrí la terminal en la carpeta que contiene `package.json`. Antes de arrancar, revisá que la terminal no herede variables de un servidor real.

| Objetivo | Comando | Datos |
|---|---|---|
| Practicar desde cero | `npm run demo` | Perfiles ficticios sin pedidos iniciales. SQLite en memoria. |
| Comparar propuestas de auto y moto | `npm run ejemplo` | `--demo --example` crea dos pedidos ficticios en memoria con dos ofertas cada uno. |
| Practicar por HTTPS desde el celular | `npm run ensayo` | Demo aislada por navegador, hasta una hora. Solo perfiles ficticios. |
| Desarrollo local persistente | `npm start` sin `DATABASE_URL` | SQLite en `DB_FILE`. Las cuentas se crean en el primer uso. |
| Ensayo del piloto | `npm start` con `DATABASE_URL` o imagen Docker | PostgreSQL externo con PostGIS habilitado. Requiere el controlador `pg`. |

Las prácticas locales `npm run demo` y `npm run ejemplo` usan exclusivamente `127.0.0.1` e ignoran el archivo `.env`. Entrá por la dirección exacta que muestra la consola, normalmente [http://127.0.0.1:4310](http://127.0.0.1:4310). El nombre de host debe coincidir. Detené el proceso con Ctrl+C para descartar los datos.

Para el ensayo web se usa un servicio Node.js con Node 24.15.0 o compatible y arranque `npm run ensayo`. La ruta de salud es `/healthz`. El proceso escucha en el `PORT` asignado y toma su origen HTTPS de `RENDER_EXTERNAL_URL` o `PUBLIC_ORIGIN`. No agregues `DB_FILE`, `DATABASE_URL`, `ADMIN_PHONE` ni `ADMIN_PASSWORD`. No necesita una base externa. No uses el Dockerfile operativo para esta práctica.

Cada visita necesita una cookie segura de navegador para su espacio de práctica y otra cookie para el rol elegido. Se admiten hasta 48 prácticas simultáneas y 450 escrituras por práctica. No se registran cuentas reales. El GPS requiere acción y permiso del visitante en el formulario. La hora de expiración corre desde el primer acceso. Los reinicios borran todas las prácticas. Usá una única instancia sin persistencia y HTTPS.

Para desarrollo persistente en Windows, si la carpeta del proyecto está sincronizada con OneDrive, guardá la base en un directorio local privado fuera de la sincronización. En PowerShell, después de revisar las variables de la terminal y de `.env`, ejecutá

```powershell
$env:DB_FILE = Join-Path $env:LOCALAPPDATA 'PulsoAuxilio\dev\auxilio.sqlite'
npm start
```

Las variables del proceso tienen prioridad sobre el archivo `.env`. En SQLite se usa WAL. Conservá juntos los archivos de trabajo y evitá directorios de red. Cambiar a PostgreSQL inicia otro almacén. El servidor no traslada automáticamente los registros de SQLite.

## 2. Configuración y primer administrador

`npm start` lee opcionalmente `.env`. Tomá `.env.example` como referencia. En un servidor inyectá secretos mediante el mecanismo privado del entorno de ejecución. No los incluyas en la imagen, en la línea de comandos, en Git ni en carpetas compartidas.

| Variable | Uso |
|---|---|
| `HOST` | `127.0.0.1` por defecto. La imagen escucha en `0.0.0.0` dentro de la red privada y exige un origen HTTPS. |
| `PORT` | Puerto HTTP interno, por defecto `4310`. |
| `NODE_ENV` | `production` obliga a configurar PostgreSQL y un origen HTTPS. Impide arrancar en modo demo. |
| `PUBLIC_ORIGIN` | Origen HTTPS canónico del navegador, por ejemplo `https://auxilio.example.org`, sin ruta, consulta ni barra final. Incluí el puerto externo si es distinto de 443. |
| `DB_FILE` | Archivo SQLite local. Si se omite, se usa `data/auxilio.sqlite` relativo al directorio de ejecución. |
| `DATABASE_URL` | URI privada de PostgreSQL. Tiene prioridad sobre `DB_FILE`. Para conexiones remotas configurá TLS con validación del nombre y cadena del servidor, por ejemplo `sslmode=verify-full` y la CA correspondiente. Probá el rechazo de un certificado inválido. |
| `ADMIN_PHONE`, `ADMIN_PASSWORD` | Par de variables opcional para dar de alta al primer administrador. Usá un celular argentino con característica y una contraseña única de 10 a 128 caracteres, de preferencia generada por un gestor. |
| `PULSO_TEST_DATABASE_URL` | Solo para la prueba PostgreSQL de [DATABASE.md](DATABASE.md). Usá una base local descartable con PostGIS, separada de las bases de operación y restauración. |
| `AUXILIO_TEST_NETWORK` | Solo para pruebas. El valor `1` habilita solicitudes reales de prueba sobre loopback en un entorno que permita esa conexión. Por defecto se usa HTTP entre streams en memoria. |

En la primera ejecución persistente, mantené cerrado el acceso público. Definí ambas variables de administración, arrancá la aplicación y comprobá el inicio de sesión y el acceso al panel. Retirá ambas variables y reiniciá. El alta se omite si ya existe ese administrador. Reinyectar otra contraseña no la cambia. Otro número nuevo puede crear un administrador adicional. Si el teléfono pertenece a otro rol, el arranque se interrumpe. Sin estas variables se puede iniciar el servidor sin administrador.

Las zonas y condiciones iniciales se cargan desde `config/defaults.json` al inicializar la configuración. Revisá las condiciones y la cobertura desde el panel antes de abrir inscripciones.

## 3. Ensayo con PostgreSQL y PostGIS

En infraestructura autorizada, prepará una base exclusiva de ensayo y una identidad de migración separada de la identidad de ejecución. Instalá y habilitá PostGIS con una cuenta de administración de base antes del primer arranque. La siguiente consulta debe devolver las versiones esperadas y el esquema elegido.

```sql
SELECT current_database(), current_user, current_schema(), postgis_full_version();
```

1. Usá un esquema dedicado escribible por la identidad de migración. Para ambas identidades dejá ese esquema primero en `search_path`, seguido por el esquema de PostGIS. Restringí la creación de objetos a roles de confianza.
2. Para ejecutar con Node sin Docker, instalá el controlador en la copia de despliegue con `npm install --no-save --package-lock=false --omit=dev --ignore-scripts pg@8`. La imagen ya incluye este paso.
3. Inyectá `DATABASE_URL` de migración en un proceso de una sola ejecución. Verificá el destino antes de ejecutar el comando siguiente desde la raíz de la aplicación. Abre la conexión, aplica las migraciones pendientes y cierra sin escuchar HTTP.

```sh
node --input-type=module -e "import {openDb} from './src/db.mjs'; if (!process.env.DATABASE_URL) throw Error('Falta DATABASE_URL'); const db=await openDb(); await db.close()"
```

4. Revisá que `SELECT version, applied_at FROM schema_versions ORDER BY version` devuelva 001, 002 y 003, y que existan los índices `providers_location` y `jobs_owner`. Concedé al rol de ejecución uso de los esquemas y funciones necesarios, lectura de las tablas de aplicación y permisos limitados de escritura. Necesita insertar registros de aplicación, actualizar `settings`, `zones`, `providers`, `exemptions`, `jobs` e `incidents`, y eliminar sesiones. En las nuevas tablas `settings_history` y `job_requests` concedé solo `SELECT` e `INSERT`. Reservá las escrituras en `schema_versions` y el DDL al migrador. Volvé a verificar permisos con cada versión.
5. Sustituí la conexión por la del rol de ejecución, configurá el origen y realizá el alta inicial en privado. Si el rol carece de permisos ante una migración pendiente, ejecutá el paso de migración con la identidad correspondiente. Evitá otorgar privilegios de propietario al servidor.

Al pasar de 001 a 002, verificá que la versión comercial de partida coincida con las condiciones que estaban vigentes, con su fecha previa y autor nulo. En una base nueva, comprobalo después del primer inicio de la aplicación. La migración conserva los contratos y las condiciones de alta existentes. Los pedidos anteriores siguen sin clave de reintento.

Después de migrar de 002 a 003 en una copia descartable, compará los saldos y contratos con los previos. Confirmá que los presupuestos anteriores conserven medio de llegada sin informar y que las fichas previas no queden habilitadas para motos automáticamente. Antes de habilitar el servicio, revisá los tipos declarados y la movilidad con cada prestador.

El adaptador PostgreSQL serializa las mutaciones con un bloqueo de transacción compartido por las instancias. Medí latencias y esperas con operaciones concurrentes, especialmente aceptación de ofertas, cierres y conciliaciones. Aumentar las réplicas por sí solo no elimina esta limitación.

## 4. Imagen de ensayo y proxy

Construí la imagen en un equipo con Docker y acceso al registro de imágenes y a npm. La construcción descarga la rama 24 de Node y la rama 8 de `pg`. Antes de promover una versión, fijá el digest de la base y un árbol de dependencias verificado con archivo de bloqueo. Conservá el digest de la imagen aprobada.

```sh
docker build -t pulso-auxilio:ensayo .
docker run --rm --name pulso-auxilio-ensayo --read-only --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:4310:4310 -e DATABASE_URL -e PUBLIC_ORIGIN -e ADMIN_PHONE -e ADMIN_PASSWORD pulso-auxilio:ensayo
```

El ejemplo presupone un proxy en el mismo host y las variables ya inyectadas en la terminal protegida. Pasá las variables de administración solo en el alta inicial. El contenedor corre como usuario `node` y usa PostgreSQL fuera del contenedor. Si el proxy se ejecuta en otro contenedor, conectá ambos por una red privada y omití la publicación del puerto. Reservá tiempo para el cierre por `SIGTERM` y medí el uso de memoria con autenticaciones concurrentes.

El proxy termina TLS y reenvía HTTP por la red interna. Aceptá únicamente el dominio previsto, redirigí HTTP a HTTPS en el borde, deshabilitá el caché para la API y conservá rutas, cookies y encabezados. El siguiente fragmento de Nginx se ubica dentro del servidor HTTPS del dominio aprobado. Requiere configurar por separado certificado, rechazo de dominios desconocidos y límites por cliente.

```nginx
location / {
    client_max_body_size 32k;
    proxy_pass http://127.0.0.1:4310;
    proxy_set_header Host $http_host;
    proxy_set_header Origin $http_origin;
    proxy_cache off;
}
```

- El servidor compara `Host` con el host y puerto de `PUBLIC_ORIGIN` en todas las rutas, incluso `GET /healthz`. Cada POST requiere el `Origin` original exacto del navegador. Evitá reemplazarlo por un valor fijo. Una discrepancia devuelve 403.
- `GET /healthz` ejecuta una consulta SQL sencilla y debe responder 200 con `{"ok":true}`. El control interno de Docker envía el host esperado. Para comprobar TLS y el proxy, repetí la consulta desde el origen público autorizado.
- El limitador en memoria cuenta por dirección del socket y proceso. En esta versión permite 160 POST por minuto y 16 en conjunto para registro e ingreso. Detrás de un proxy, los usuarios pueden compartir la misma cuota y recibir 429. `X-Forwarded-For` no cambia este comportamiento. Limitá por IP real en el borde y medí las cuotas compartidas. Antes de ampliar el acceso, implementá identificación de clientes desde proxies de confianza y contadores compartidos entre réplicas.

## 5. Respaldo, restauración y reversión

Antes de cada migración definí la pérdida de datos tolerable y el tiempo máximo de recuperación. Automatizá respaldos cifrados fuera del host, con acceso restringido y una política de retención. Registrá la versión de aplicación y base asociada. Probá la recuperación en un destino aislado, sin tráfico público ni conexiones a servicios reales.

**SQLite de desarrollo.** Cerrá el proceso y verificá que no haya otros escritores. Para obtener una copia consistente usá la API de respaldo de SQLite. En el siguiente ejemplo `DB_FILE` debe estar definido explícitamente y apuntar a la base que se quiere copiar. `BACKUP_FILE` debe ser una ruta nueva en una carpeta privada existente.

```sh
node --input-type=module -e "import {DatabaseSync,backup} from 'node:sqlite'; import {existsSync} from 'node:fs'; const {DB_FILE:src,BACKUP_FILE:dst}=process.env; if (!src || !existsSync(src) || !dst || existsSync(dst)) throw Error('Revisá origen y destino'); const db=new DatabaseSync(src,{readOnly:true}); try {await backup(db,dst)} finally {db.close()}"
```

Para ensayar la restauración, duplicá el respaldo en un directorio vacío, ejecutá `PRAGMA integrity_check` y `PRAGMA foreign_key_check` sobre la copia y apuntá `DB_FILE` de un proceso local aislado a esa copia. Asegurate de que no haya `DATABASE_URL` en el proceso ni en `.env`.

**PostgreSQL.** Combiná las copias del operador y recuperación a un punto en el tiempo, cuando estén disponibles, con una exportación lógica de ensayo. Usá herramientas compatibles con la versión del servidor. Este ejemplo presupone dos servicios de conexión configurados por el operador, una ruta de respaldo nueva y una base de restauración vacía con PostGIS disponible. Comprobá sus destinos por separado y usá exclusivamente respaldos de confianza.

```sh
psql "service=auxilio_origen" -c "SELECT current_database(), current_user, inet_server_addr()"
psql "service=auxilio_recuperacion" -c "SELECT current_database(), current_user, inet_server_addr()"
pg_dump --dbname="service=auxilio_origen" --format=custom --file=auxilio-ensayo.dump
pg_restore --list auxilio-ensayo.dump
pg_restore --dbname="service=auxilio_recuperacion" --no-owner --no-privileges --exit-on-error --single-transaction auxilio-ensayo.dump
```

El destino requiere permisos para restaurar el esquema y la extensión. Reaplicá los permisos del rol de ejecución. Invalidá las sesiones restauradas en el destino aislado antes de habilitar accesos. Verificá versiones, búsqueda geográfica, cantidad de contratos y movimientos, saldos por prestador y acceso por rol. Medí cuánto demoró la recuperación y contrastá el resultado con los objetivos definidos.

**Reversión.** Detené el ingreso de nuevas operaciones y preservá el estado fallido. Volvé a la imagen anterior únicamente si admite la versión de esquema presente. Si el esquema cambió de forma incompatible, recuperá una copia en una base separada, conciliá las operaciones posteriores al respaldo y validá los saldos antes de dirigir el tráfico a ese destino. El proyecto no incluye migraciones descendentes automáticas.

## 6. Controles antes de sumar usuarios reales

- Ejecutá `npm run check` y `npm test`, revisá [TESTING.md](TESTING.md) y repetí el flujo completo con PostgreSQL, PostGIS y el proxy del ensayo. Probá límites de cobertura, acceso cruzado, aceptación concurrente y conservación de porcentajes históricos.
- Confirmá la desactivación de perfiles de demo, la ausencia de `example_job_id`, el alta administrativa, la aprobación manual de prestadores y el cierre de sesión. Ensayá la recuperación de cuentas y la verificación de identidad antes de admitir números reales.
- Comprobá que solo administración pueda consultar el historial comercial y que cada prestador recupere sus propias condiciones de alta. Simulá dos cambios con el mismo `expected_updated_at` y verificá que solo se confirme uno. Revisá la conversión de la hora de Tucumán al vencimiento UTC de promociones.
- Repetí la creación de un pedido con la misma cuenta, el mismo `request_id` y los mismos datos. Verificá que haya un único pedido y un solo evento de apertura. Tras una pérdida de conexión sin clave recuperable, consultá el historial antes de volver a enviar.
- Revisá el proceso de tratamiento de ubicaciones y mensajes, soporte, incidentes y baja de usuarios. Definí responsables de conciliación. El registro contable de una comisión no demuestra que se haya cobrado.
- Verificá permisos de geolocalización en teléfonos reales, con y sin GPS, y el comportamiento con red intermitente. Probá el flujo con ayuda humana si nadie cotiza.
- Monitoreá errores 5xx, respuestas 429, picos de memoria, demoras de base y disponibilidad. Evitá registrar credenciales, cookies, teléfonos, coordenadas o cuerpos completos. Registrá las evidencias de ensayo y obtené autorización de publicación.

## Referencias de operación

- [Imagen oficial de Node](https://hub.docker.com/_/node) y [referencia de Dockerfile](https://docs.docker.com/reference/dockerfile/).
- [PostGIS](https://postgis.net/documentation/getting_started/), [TLS en node-postgres](https://node-postgres.com/features/ssl) y [proxy de Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).
- [SQLite WAL](https://www.sqlite.org/wal.html), [API SQLite de Node](https://nodejs.org/api/sqlite.html), [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) y [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html).
