# Seguridad y privacidad de DaleGo

## Alcance de la versión piloto

El ensayo web solo acepta identidades ficticias y usa una base en memoria por navegador. Los perfiles de administración de práctica solo manejan los datos de esa base. El proceso no recibe credenciales de la operación ni se conecta a plataformas de cobro. Usá textos inventados y omití datos personales reales.

El piloto vincula personas y registra información precisa sobre su ubicación, contacto y actividad económica. Las pruebas locales cubren comportamientos concretos. Antes de incorporar personas reales hay controles operativos y verificaciones pendientes. Este documento distingue lo implementado de esas tareas y complementa [DEPLOYMENT.md](DEPLOYMENT.md).

## Controles que aplica el servidor

| Área | Comportamiento implementado | Código |
| --- | --- | --- |
| Práctica | Los perfiles ficticios solo se habilitan en una base descartable, con acceso local en `127.0.0.1` y fuera del modo de producción. Al finalizar el proceso se pierden los datos | `src/server.mjs` y `src/auth.mjs` |
| Registro | Solo admite conductores y prestadores. Normaliza celulares argentinos y exige unicidad. Registra una copia de las tarifas al dar de alta al prestador. Si hay un importe positivo exige aceptación de la versión vigente | `src/auth.mjs` y `src/util.mjs` |
| Contraseñas | De 10 a 128 caracteres, con un mínimo de 10 tras recortar espacios exteriores. Se usa `scrypt` asíncrono con `N=131072`, `r=8`, `p=1`, sal aleatoria de 32 bytes y salida de 64 bytes. Compara la derivación con `timingSafeEqual` | `src/auth.mjs` |
| Sesiones | Identificador aleatorio de 32 bytes. Se guarda su resumen SHA-256. Cookie `sid` con `Path=/`, `HttpOnly`, `SameSite=Strict` y vigencia fija de 12 horas. Con origen HTTPS agrega `Secure`. Ingresar, registrarse o cambiar de perfil de demo reemplaza la sesión del navegador | `src/auth.mjs` |
| Solicitudes | Valida `Host` en todas las solicitudes y el origen exacto de cada `POST`. Solo acepta `GET` y `POST`. Las escrituras requieren un objeto JSON de hasta 32 KiB. Los tiempos configurados son 10 segundos para encabezados y 20 para recibir la solicitud | `src/server.mjs` |
| Navegador | Lista explícita de recursos. CSP del propio origen con excepciones para imágenes de OpenStreetMap y consultas a Photon. Las llamadas a estos servicios incluyen solo el origen como referencia. La geolocalización está limitada al propio sitio. Cámara y micrófono permanecen deshabilitados. HSTS con `max-age=31536000` para HTTPS | `src/server.mjs` |
| Datos y dinero | SQL parametrizado, controles por rol y por pedido, escrituras transaccionales y enteros en centavos. La base impide modificar o eliminar contratos, condiciones de alta, versiones comerciales, claves de reintento, movimientos y auditoría mediante operaciones ordinarias. Protege el desglose contratado | `src/db.mjs`, `src/jobs.mjs`, `src/management.mjs` y `db/` |

Al cerrar sesión se invalida el identificador presentado. Otras sesiones del mismo usuario pueden seguir vigentes hasta su vencimiento. El servidor comprueba el vencimiento al leer la sesión y limpia las vencidas durante las operaciones de autenticación. El navegador no recibe el resumen de la contraseña.

### Límite de solicitudes

El proceso conserva contadores de un minuto por dirección de la conexión directa, obtenida de `req.socket.remoteAddress`. Aplica hasta **160 POST por minuto** y un límite adicional combinado de **16 registros e inicios de sesión por minuto**. Ambos se contabilizan antes de procesar el cuerpo. Al llegar al tope responde HTTP 429. La estructura tiene capacidad para 10.000 claves y elimina las vencidas cuando necesita espacio.

Los contadores son locales al proceso y se reinician con él. Detrás de un proxy varios usuarios pueden compartir la misma dirección y agotar el cupo conjunto. Los `GET` quedan fuera de estos contadores. Antes de abrir el piloto, medí la concurrencia de autenticación y el consumo de memoria de `scrypt`. Definí con el operador del proxy límites por cliente y cuenta, protección de lecturas y una estrategia compartida entre instancias. No confíes en direcciones reenviadas por clientes sin una cadena de proxies controlada.

## Visibilidad de datos

| Persona | Datos que puede consultar |
| --- | --- |
| Visitante | Servicios, configuración comercial vigente, centros y radios de localidades activas, indicador de demo y estado de salud mínimo. En `npm run ejemplo` y `npm run ensayo`, también los UUID de los dos pedidos ficticios. Consultar cada detalle requiere una sesión autorizada. |
| Conductor | Pedidos propios, ofertas y reputación de sus oferentes, vínculos personales aprobados, contrato, mensajes y sus propias incidencias |
| Prestador con o sin aprobación | Su cuenta corriente, acreditaciones y condiciones originales de alta mediante `GET /api/account`. La identidad se toma de la sesión. |
| Prestador antes de la adjudicación | Pedidos abiertos compatibles con servicio, disponibilidad, aprobación y radio. Recibe vehículo, descripción, localidad, distancia aproximada al kilómetro y su propia oferta |
| Prestador elegido | Datos operativos del pedido asignado, domicilio, coordenadas, contraparte, mensajes, oferta propia, contrato y sus incidencias. También puede consultar su propia cuenta corriente |
| Administración | Pedidos, coordenadas, conversaciones, perfiles y celulares de prestadores, acreditaciones, incidencias, cobros y métricas. `GET /api/admin` incluye el historial de condiciones desde la versión de partida y los últimos 100 registros de auditoría. |

La contratación habilita el teléfono de la contraparte tanto para el conductor como para el prestador. La cancelación bloquea envíos nuevos en el chat y retira el teléfono, el domicilio y las coordenadas precisas de la vista del prestador. El historial anterior de mensajes sigue disponible. En servicios completados permanecen accesibles los datos del pedido contratado y el chat. Cerrar o cancelar un trabajo no elimina copias que alguien ya haya obtenido.

La suspensión de la ficha de un prestador le impide leer o modificar pedidos activos e históricos, incluso si conserva el enlace. Puede seguir consultando su cuenta corriente. La suspensión no cancela el pedido pendiente. Administración debe revisar de inmediato los casos en curso y coordinar la respuesta con el conductor.

El filtrado de teléfonos y correos en determinados campos libres reduce exposiciones accidentales. **El texto libre puede revelar información privada.** Evitá incluir contacto, domicilio, patente, documentación o datos bancarios en la descripción, la nota de la oferta o la evidencia del canal personal. La ubicación se informa por coordenadas. El sistema no certifica la presencia de una persona en el lugar.

`public/sw.js` muestra una página de desconexión si falla la navegación. No mantiene una caché de pedidos ni una cola de envíos. Una interrupción puede ocurrir después de que el servidor haya aceptado una escritura. Al reconectar, consultá el estado antes de repetirla.

Para `POST /api/jobs`, un conductor puede reintentar el mismo envío con un `request_id` UUID v4. La clave se vincula al titular autenticado y no aparece en listados ni detalles. Si el contenido normalizado cambia, reutilizarla devuelve HTTP 409. Con otra clave, sin ella o desde otra cuenta se puede crear otro pedido. La aplicación conserva la clave en el borrador en memoria cuando el navegador admite `crypto.randomUUID()`. Tras recargar o salir del formulario, revisá el historial antes de enviar de nuevo. Esta protección no se extiende a mensajes, pagos u otras escrituras.

## Administración y conciliación

En el arranque persistente, `ADMIN_PHONE` y `ADMIN_PASSWORD` permiten crear una cuenta administrativa si ese número aún no existe. Deben configurarse juntos. Presentar de nuevo el mismo celular con una contraseña distinta no modifica la cuenta ya creada. Si el número pertenece a otro rol, se rechaza el arranque. Retirá esos secretos del entorno tras comprobar el alta y custodiá los accesos por separado.

Solo administración puede consultar `settings_history` y guardar nuevas condiciones. La versión de partida se registra sin autor y cada cambio posterior identifica a quien lo hizo. El panel envía `expected_updated_at` para rechazar cambios sobre una versión desactualizada. Los clientes que omiten este campo opcional pueden sobrescribir una edición ajena. Ante HTTP 409, revisá la configuración vigente antes de guardar. Las promociones vencen en el instante UTC guardado, que queda excluido del beneficio.

Cada pedido admite un solo contrato, un cargo de comisión y una reseña. Las condiciones económicas se fijan al aceptar la oferta. Una acreditación personal exige aprobación administrativa y un pedido dirigido a ese prestador. Se vuelve a comprobar al contratar. El servidor registra la declaración de cierre del prestador. Las transacciones entre particulares y los pagos de comisiones requieren comprobación externa.

Registrá en la cuenta corriente solo pagos confirmados, con una referencia que identifique cada operación. El servidor rechaza una referencia ya asentada para el mismo prestador. Verificá el saldo y los asientos antes de reintentar. La auditoría conserva cambios administrativos y cancelaciones efectuadas por administración. No hay auditoría completa de lecturas, autenticaciones ni exportaciones. Una persona con acceso privilegiado al motor o al servidor requiere controles adicionales independientes de la aplicación.

## Verificaciones pendientes antes de abrir el piloto

1. **Identidad y acceso.** Acordá quién acredita celulares, documenta la evaluación de prestadores y resuelve recuperaciones de cuenta. El formulario normaliza números sin verificar posesión. El alta duplicada y la vinculación de clientes pueden revelar si un teléfono ya existe. Incorporá verificación de titularidad, recuperación controlada, cierre global de sesiones y un segundo factor para administradores. Limitá el acceso administrativo a responsables identificados.
2. **Entorno y secretos.** Exigí `NODE_ENV=production`, un `PUBLIC_ORIGIN` HTTPS exacto y PostgreSQL con PostGIS probado. El proceso de Node atiende HTTP detrás del proxy. Configurá TLS, restringí el puerto interno y verificá el encabezado `Host`. Revisá por separado la conexión cifrada y los permisos de la base. Mantené secretos, registros, bases y respaldos fuera de Git, imágenes, paquetes entregables y carpetas sincronizadas.
3. **Privacidad.** Determiná la información que se solicitará a cada persona, los plazos de conservación de coordenadas y conversaciones, las reglas para ocultar datos tras el cierre y el proceso de consulta, rectificación y baja. Validá el encuadre con responsables locales. No hay borrado automático de historiales ni cifrado por campo en la aplicación. Protegé los volúmenes y respaldos. Limitá la evidencia de acreditación al mínimo necesario.
4. **Operación.** Definí quién atiende pedidos sin respuesta, suspensiones durante trabajos, incidentes, reclamos por cierre y pagos controvertidos. Evitá tomar una captura de transferencia como confirmación automática. Ensayá el tratamiento de un registro contable incorrecto sin alterar el original. El piloto no incluye reversión contable ni verificación bancaria automática.
5. **Infraestructura y pruebas.** Repetí la matriz de roles en un entorno autorizado con PostgreSQL, PostGIS, TLS, proxy y teléfonos de prueba. Confirmá aislamiento entre cuentas, límites, recuperación de copias, cambios simultáneos, sesión vencida y red intermitente. Revisá la versión exacta del controlador `pg` y la imagen antes de promoverlas. Probá alertas sobre 429, errores 5xx y consumo de recursos.
6. **Monitoreo y seguimiento.** Evitá registrar cuerpos, claves, cookies, identificadores de sesión, celulares y coordenadas en el proxy, la aplicación o las herramientas de soporte. Definí auditoría de accesos sensibles, tiempos de atención y una vía privada para reportes. El código actual responde con un mensaje genérico ante errores internos.

## Si se informa un incidente de seguridad

1. Designá una persona responsable y registrá fecha UTC, entorno, rol, acción e identificador interno afectado. Retirá del reporte cualquier secreto o dato de terceros que no sea imprescindible.
2. Limitá el acceso afectado y preservá evidencia en un espacio restringido. La suspensión de una ficha de prestador limita su actividad comercial y no cierra sus sesiones. Si la causa afecta autenticación o datos sensibles, coordiná la revocación con el operador autorizado.
3. Determiná qué personas, servicios y cobros pudieron verse afectados. Conciliá contratos, movimientos e incidencias antes de reanudar la operación. Coordiná la comunicación con los responsables de privacidad y soporte.
4. Reproducí el fallo con identidades ficticias en una base aislada, agregá una prueba de regresión y documentá el resultado en el registro interno. Verificá los permisos por rol y la restauración antes de habilitar de nuevo el acceso.

## Evidencia y límites

`test/access.test.mjs` cubre acceso por rol, origen y tipo de contenido, cierre de sesión, límites del cuerpo, datos de terceros, cobertura, cancelación e incidencias. `test/suspension.test.mjs` comprueba el efecto de suspender una ficha. `test/flow.test.mjs` verifica aceptación simultánea, unicidad del cargo, cambios de tarifas y revocación de acreditaciones. `test/db.test.mjs` y `test/money.test.mjs` comprueban persistencia, integridad y cálculo.

`test/moto.test.mjs` cubre permisos por vehículo, canal personal, movilidad tomada de la ficha y rechazo de propuestas desactualizadas. `test/terms.test.mjs` comprueba el acceso a condiciones propias, la reserva del historial administrativo, las ediciones simultáneas y la migración de SQLite. `test/retries.test.mjs` cubre el aislamiento de claves entre conductores, la repetición de envíos y los conflictos de datos.

La ejecución local usa HTTP de Node conectado mediante streams y bases SQLite de prueba. La prueba con sockets es opcional. Una ejecución local exitosa no certifica el entorno de producción. Consultá [TESTING.md](TESTING.md) y [PROJECT_STATUS.md](PROJECT_STATUS.md) para conocer el alcance verificado y los pendientes.
