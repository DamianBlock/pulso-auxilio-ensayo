# DaleGo · Arquitectura

El piloto usa un servidor Node.js 24.15 o compatible. El mismo origen entrega la interfaz web y la API JSON. El conductor, el prestador y administración acceden desde el navegador con permisos diferentes. El servidor decide qué puede leer y modificar cada persona. Las tres vistas comparten pedidos, contratos y movimientos.

## Recorrido de una solicitud

```mermaid
flowchart TD
    N["Navegador"] --> S["Servidor HTTP"]
    S --> P["Archivos públicos"]
    S --> A["API y sesiones"]
    A --> J["Pedidos y presupuestos"]
    A --> G["Fichas y administración"]
    J --> M["Cálculo de importes"]
    A --> D["Adaptador de datos"]
    J --> D
    G --> D
    D --> E{"Modo de ejecución"}
    E -->|"Demo"| I["SQLite en memoria"]
    E -->|"Desarrollo persistente"| L["SQLite en disco"]
    E -->|"Conexión configurada"| R["PostgreSQL con PostGIS"]
```

Cada proceso elige un único destino al iniciar. La demo exige la interfaz local `127.0.0.1`, crea cuatro identidades ficticias y pierde los datos al cerrar. En modo persistente, `DATABASE_URL` selecciona PostgreSQL. Si falla la conexión, el arranque se interrumpe. En desarrollo sin esa variable se usa SQLite en disco. Definí `DB_FILE` fuera de carpetas sincronizadas para conservar datos locales. El modo de producción exige PostgreSQL y un origen HTTPS, con TLS a cargo del proxy.

## Dónde intervenir

| Componentes | Responsabilidad |
| --- | --- |
| [app.js](public/app.js), [detail.js](public/detail.js), [panels.js](public/panels.js) | Navegación por fragmentos de URL, formularios de cuenta y pedido, seguimiento, cotización, panel del prestador y administración. |
| [sw.js](public/sw.js) | Respuesta de desconexión al navegar sin red. No encola solicitudes ni guarda una copia local de los pedidos. |
| [server.mjs](src/server.mjs) | Lista de archivos públicos, encabezados, control de origen y tamaño de solicitudes, límites de frecuencia, sesión y despacho a los módulos. |
| [auth.mjs](src/auth.mjs), [defaults.json](config/defaults.json) | Configuración inicial y localidades al crear la base, cuentas de práctica, acceso por celular y contraseña, sesiones y estado permitido para la cuenta. |
| [management.mjs](src/management.mjs) | Cobertura de prestadores, aprobación, acreditación de clientes propios, reglas comerciales, conciliación y auditoría administrativa. |
| [jobs.mjs](src/jobs.mjs) | Visibilidad por pedido, presupuestos, aceptación, estados, conversaciones, incidencias, calificaciones y cargos al cierre. |
| [money.mjs](src/money.mjs), [util.mjs](src/util.mjs) | Cálculos económicos, validaciones comunes, servicios, distancia y acceso a parámetros vigentes. |
| [db.mjs](src/db.mjs), [esquema inicial](db/001.sql), [historial de versiones](db/002.sql), [vehículos y movilidad](db/003.sql) | Migraciones comunes y complementos por motor, consultas parametrizadas, transacciones, búsqueda por radio y restricciones de integridad. |

El navegador consulta periódicamente las vistas de seguimiento mientras están activas y evita reemplazar formularios en edición. El cliente puede mostrar una estimación. Ante cambios concurrentes, prevalecen los permisos y valores que el servidor vuelve a comprobar al procesar cada acción.

## Qué pasa si se pierde la respuesta al crear un pedido

Cuando el navegador dispone de un generador de UUID, la interfaz conserva un `request_id` para reintentar el mismo envío sin salir del borrador. Al recibir `POST /api/jobs`, el servidor vincula esa clave con el conductor autenticado y el pedido mediante `job_requests`. El pedido, la clave y su primer evento se guardan en la misma transacción.

Si el conductor repite la clave y los datos normalizados coinciden, recibe el identificador original, incluso si el pedido ya avanzó. Al reutilizar la clave con información distinta, la API devuelve HTTP 409. Si se edita el envío, se vuelve a abrir el formulario o falta la clave, se puede crear otro pedido. Ante una respuesta incierta, revisá el historial antes de iniciar uno nuevo.

## Del presupuesto al saldo

1. **Solicitud y visibilidad.** El servidor comprueba la localidad activa y el punto de referencia. Filtra los pedidos abiertos por aprobación, disponibilidad, servicio, zona, radio y canal personal. El prestador sin contrato recibe un resumen sin dirección, coordenadas exactas ni teléfono del conductor. El texto libre todavía puede revelar datos.
2. **Presupuesto.** Cada oferta guarda seis importes, una demora y una nota. El servidor calcula el total y la base en centavos enteros. La tasa se expresa en puntos básicos y el producto se calcula con `BigInt`. La oferta se vincula al pedido y al prestador mediante claves de la base.
3. **Aceptación.** Dentro de la transacción se releen el pedido, la oferta, la elegibilidad del prestador, el medio de pago y las condiciones aplicables. Se actualiza el pedido, se inserta el contrato y se registra el evento. En caso de error, se revierte el conjunto.
4. **Historial.** La fila `settings` contiene la configuración vigente. La migración 002 agrega `settings_history` para conservar la versión de partida y los cambios posteriores con su autor. Administración accede al historial mediante `GET /api/admin`. Cada prestador puede consultar en `GET /api/account` sus condiciones de alta, guardadas en `subscriptions.terms`. El contrato conserva condiciones, motivo de exención, montos y medio de pago, y referencia el desglose de la oferta elegida. Cambiar la tasa más tarde no altera esos importes. El tipo de vehículo se fija en el pedido. La propuesta conserva el medio de llegada declarado al cotizar. En una solicitud abierta, la selección se ofrece al conductor solo si el prestador puede atender ese vehículo y mantiene la movilidad presupuestada. El servidor vuelve a verificar las condiciones al aceptar.
5. **Cierre y conciliación.** El cierre registra estado, evento y un cargo por la comisión guardada. La restricción única de `ledger.job_id` evita duplicar el cargo. Un pago verificado por administración crea otro movimiento con signo negativo. El saldo es la suma de los movimientos del prestador. El pago directo del conductor no entra en esa cuenta corriente.

Los disparadores de ambos motores protegen contratos, condiciones de alta, movimientos y auditoría contra actualizaciones y borrados. La oferta contratada queda protegida por disparadores y referencias. La aplicación no incluye reversión automática de asientos.

## Concurrencia y límites

SQLite ordena las consultas en una cola por conexión y abre las escrituras con `BEGIN IMMEDIATE`. Usá una sola instancia por archivo. El adaptador PostgreSQL utiliza una conexión por transacción y un bloqueo transaccional común a las instancias de la aplicación. Esta estrategia simplifica la aceptación y el cierre simultáneos, pero puede limitar la capacidad cuando crezca el número de pedidos.

SQLite calcula proximidad en JavaScript. PostgreSQL usa `ST_DWithin` con distancias en metros en la consulta de prestadores próximos. El listado de trabajos todavía compara los candidatos con el radio del prestador en JavaScript. El radio mide distancia en línea recta y la demora la declara el prestador.

## Cómo ampliar el piloto

- Para una ruta nueva, documentá el contrato en [API.md](API.md), validá el cuerpo en el servidor y agregá controles por rol y por recurso. Incluí una prueba que rechace el acceso indebido y compruebe que no cambiaron los datos.
- Para una modificación de datos, mantené las dos variantes de la migración y verificá instalación, actualización y persistencia con bases descartables. Consultá [DATABASE.md](DATABASE.md).
- Para cambiar tarifas o exenciones, preservá las condiciones de contratos anteriores y probá redondeo, suspensión, canal personal y cierre concurrente según [BUSINESS_RULES.md](BUSINESS_RULES.md).
- Para distinguir componentes escritos de entornos realmente ensayados, revisá [PROJECT_STATUS.md](PROJECT_STATUS.md). La preparación de un despliegue autorizado está en [DEPLOYMENT.md](DEPLOYMENT.md).
