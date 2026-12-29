# API de DaleGo · piloto 1.0

## Mi taller y tarjeta en el piloto · esquema 010

- `GET /api/taller` devuelve solo clientes, últimas versiones de trabajos, gastos, recordatorios, consultas y tarjeta de la cuenta prestadora. `POST /api/taller` recibe `action` (client, work, expense, reminder, card o inquiry), `request_id` UUID y campos específicos. Para editar, incluir id y revision, salvo tarjeta con revision inicial 0. El dueño se deduce de la sesión. La PWA compara además X-DaleGo-Cuenta para detectar cambios de cuenta entre pestañas.
- Los importes son centavos enteros. El trabajo recibe labor_cents, materials_cents, travel_cents y other_cents, cada uno entre cero y 1.000.000.000. Los totales y la comisión cero se calculan en servidor. Fechas AAAA-MM-DD y hora local HH:mm. Estados quote, scheduled, completed y cancelled. Las versiones previas y los gastos quedan inmutables.
- `GET /api/tarjetas/:token` devuelve solo la ficha comercial voluntaria, los servicios y las valoraciones agregadas. Un token inválido, un retiro o una inhabilitación devuelve 404. El POST exige perfil cliente, aceptaciones, request_id, alias y detail. Hasta tres consultas por día móvil y una pendiente por prestador. El taller puede archivar o convertir, sin asignación ni cobro.
- Las pruebas ejecutables en [taller.test.mjs](test/taller.test.mjs) incluyen los cuerpos completos, roles, errores y reintentos. La exportación en el navegador revalida sesión y revisión.

## Funciones del esquema 009

La [preparación del esquema](MIGRACION-009.md) y las pruebas son independientes del despliegue. Las rutas del piloto conservan el origen, la sesión y los permisos por perfil. La bandeja de privacidad propia es la excepción al bloqueo por nueva aceptación pendiente. No habilita operaciones.

| Recurso | Lectura y escritura |
| --- | --- |
| `/api/pilot/privacy` | Clientes y prestadores autenticados. GET devuelve exclusivamente sus solicitudes y respuestas. POST admite solo `request_type` con `acceso`, `rectificacion`, `oposicion`, `supresion` o `baja`. Se devuelve el identificador de la solicitud pendiente del mismo tipo o se crea una. |
| `/api/admin/privacy` | Solo administración con aceptación vigente. GET devuelve la bandeja de solicitudes. POST utiliza `request_id` y `reply` de 5 a 600 caracteres. Se rechaza una segunda respuesta. El estado indica respuesta registrada, sin dar por ejecutada la baja. |
| `/api/admin/captacion` | En la edición con revisión, omitir `contact` mantiene el permiso. Para registrarlo enviar `channel` igual a `whatsapp`, `llamada` o `ambos`, `origin` igual a `visita`, `facebook`, `consulta` o `formulario`, `date` en formato AAAA-MM-DD y `confirmed` verdadero dentro de `contact`. Para retirarlo enviar únicamente `channel` igual a `ninguno` en ese objeto. La etapa `no_contactar` retira el permiso y mantiene el bloqueo. En edición, `mobile` es booleano y solo puede ser verdadero en etapa `verificado`. El servidor asigna `mobile_since` en UTC y lo vacía si se revoca la confirmación o se cambia de etapa. Omitirlo al mantener la etapa conserva el valor. El alta requiere una localidad de `public/territorio.js` en `zone` y no admite confirmar cobertura. Los filtros y el mapa se calculan dentro de la vista de administración. Los corredores de referencia no modifican las zonas de despacho. |
| `/api/jobs/:id/additions` | Solo POST en el piloto, tras llegar o iniciar el trabajo. El prestador asignado usa `action` igual a `propose`, `request_id` UUID, `description`, `labor` y `materials` en centavos enteros. El cliente titular usa `action` igual a `accepted` o `rejected` y `addition_id`. La sesión ajena, la edición de importes por el cliente y las decisiones contradictorias se rechazan. |

En un pedido contratado y sin cancelar, el detalle autorizado devuelve `additions` y `settlement` sin reemplazar `contract`. Un adicional pendiente bloquea el cierre. Ante una desconexión, volver a leer el detalle. Reintentar con la misma referencia evita duplicarlo. Si el trabajo ya se cerró, consultar el resultado en el historial. La descarga PDF se genera en el navegador después de revalidar el detalle.

Al aprobar una ficha nueva del piloto, la administración confirma el cotejo de prueba con `documents_reviewed` verdadero y el `review_id` recibido en la documentación vigente de esa presentación. La ficha de prueba acepta vehículos de ejemplo A o B y vencimientos ficticios de licencia y seguro. Una modificación que requiere nueva revisión invalida ofertas anteriores.

## DaleGo Piloto privado · acuerdos

En el piloto, `GET /api/state` entrega `legal` con los documentos, las declaraciones, la versión, la fecha de las tarifas (`settings_at`), `pending`, `accepted_at` y la preferencia de promociones. Una sesión con `pending: true` no puede operar. La aceptación se exige por cuenta y edición, también al restaurar cookies anteriores.

- `POST /api/register` incorpora un objeto `legal` con `version`, `terms: true`, `privacy: true` y `marketing` booleano (falso si no se marcó). El prestador incluye `documentation: true`, `commercial: true`, `service: true` y `settings_at`. Se conserva `terms_at` a nivel de registro para altas o abonos con importe.
- `POST /api/pilot/consent` recibe directamente los mismos campos de `legal` y `expected_user_id` de la sesión pendiente. Rechaza la repetición, el cambio de cuenta o versión y tarifas obsoletas con 409.
- `POST /api/pilot/marketing` recibe `expected_user_id`, `version` y el booleano `marketing`. Solo registra cambios efectivos de la propia cuenta ya habilitada.
- Ambos POST requieren el origen, canal y sesión correctos. El servidor toma el titular de la sesión. El identificador esperado solo evita aplicar la elección a otra persona si se cambia de sesión en otra pestaña. No se admite ningún identificador de terceros.

Esta referencia describe el servidor de `src/server.mjs`. El cliente web usa el mismo origen. Para ensayar en memoria, ejecutá `npm run demo` si querés empezar sin pedidos o `npm run ejemplo` para comparar dos propuestas por cada pedido ficticio de auto o moto. Abrí `http://127.0.0.1:4310`. Cada perfil necesita su propia sesión para probar intercambios simultáneos. Dos pestañas del mismo perfil de navegador comparten cookies.

## Cambios de la versión con grúa y documentación

- En altas de clientes se requiere `dni` como texto de 7 u 8 dígitos. Si `GET /api/state` indica `needs_dni`, el cliente anterior lo incorpora a su próximo pedido.
- Al dar de alta la ficha de prestador o cambiar de medio de traslado, `documents` requiere `dni`, `licencia`, `licencia_hasta`, `patente`, `cedula`, `seguro` y `seguro_hasta`. Las fechas usan AAAA-MM-DD. La aprobación manual requiere `documents_reviewed` verdadero. El ensayo web admite únicamente `documents` con el único campo `example` verdadero.
- Los pedidos nuevos de grúa requieren `destination_address`, `destination_lat`, `destination_lon` y admiten `route_m` en metros enteros. Se aceptan destinos desde 20 m hasta 500 km en línea recta. Los candidatos ven `tow_km` y `tow_estimated`, sin destino exacto. En ofertas, `distance_km` mide el acercamiento, `rating` y `review_count` reflejan reseñas y `demo_rating` distingue valoraciones de ejemplo.

## Contrato HTTP

En la demo web (`npm run ensayo`), iniciá cada práctica con `GET /api/state`. La respuesta incluye `trial: true`, `example_job_id` y `example_moto_job_id`. La cookie segura `__Host-auxilio` selecciona una base en memoria exclusiva de ese navegador, con vencimiento fijo de una hora. La cookie `sid` sigue autenticando al perfil seleccionado mediante `POST /api/demo`. Las rutas de registro y login con contraseña devuelven HTTP 403 en este modo.

En ese ensayo, el conductor puede enviar `simulate: true` con un pedido nuevo. Se crean presupuestos ficticios solo de los prestadores compatibles, dentro de la misma transacción. Si la opción se omite o es falsa, se cotiza manualmente. Repetir el pedido con la misma clave no agrega propuestas. La opción se ignora fuera del ensayo web.

- Las lecturas usan `GET`. Las escrituras usan `POST` con `Origin` idéntico al origen de la aplicación y `Content-Type: application/json`. El cuerpo debe ser un objeto JSON de hasta 32.768 bytes. Para cerrar sesión enviá `{}`.
- La cookie `sid` identifica la sesión y la envía el navegador. Tiene 12 horas de vigencia. No hay claves de API ni autorización por parámetro. `Host` debe coincidir con el servidor configurado, incluido el puerto si corresponde.
- Cada éxito devuelve HTTP 200 con un objeto JSON. Cada rechazo de la API devuelve `{"error":"mensaje"}`. Programá la respuesta al error según el código HTTP. El texto puede cambiar.
- Los identificadores son UUID y las marcas de tiempo se devuelven como cadenas ISO 8601 en UTC. El cliente muestra hora de `America/Argentina/Tucuman`. Los indicadores son enteros `0` y `1`. Latitud y longitud se expresan en grados y el radio en kilómetros.
- Los importes se expresan en **centavos de ARS** como enteros seguros, sin símbolos ni separadores. La tasa se expresa en puntos básicos, donde `1000` equivale al 10 %. El servidor calcula base, importe y comisión. El límite actual por importe y por volumen contratado acumulado sin cancelaciones es `9007199254740991` centavos.
- Las listas del piloto no tienen paginación. Volvé a consultar los datos después de escribir. Si una respuesta se pierde, revisá el pedido o la cuenta antes de repetir la escritura. Solo la creación de pedidos admite una clave de reintento.

## Inicio, registro y sesiones

| Método y ruta | Acceso y datos | Respuesta |
| --- | --- | --- |
| `GET /healthz` | Público. Ejecuta una consulta mínima a la base | `{"ok":true}` |
| `GET /api/state` | Público, adaptado a la sesión | `user`, `demo`, `services`, `vehicle_types`, `transports`, `settings`, `zones`, `profile`, `exemptions` y, con ejemplos de práctica, `example_job_id` y `example_moto_job_id` |
| `POST /api/register` | `name` de 2 a 80 caracteres, `phone`, `password` de 10 a 128, `role` igual a `driver` o `provider` y, cuando corresponda, `terms_at` | `{user}` y cookie nueva |
| `POST /api/login` | `phone`, `password` | `{user}` y cookie nueva |
| `POST /api/logout` | Objeto vacío | `{"user":null}` y vencimiento de la cookie |
| `POST /api/demo` | Solo en la demo local o en el ensayo web aislado. `as` admite `driver`, `provider`, `second`, `crane` o `admin` | `{user}` y cookie nueva |

`user` contiene `id`, `name`, `phone` y `role`, o vale `null` sin sesión. Los celulares argentinos, como `0381 15 555-1201`, se normalizan a `+5493815551201`. La normalización no acredita la titularidad. El servidor rechaza la creación pública de administradores.

El estado público incluye catálogo, tarifas y zonas activas. Administración ve también las zonas inactivas. Un prestador recibe su propia ficha en `profile`. Un conductor recibe sus vínculos habilitados en `exemptions`, con `provider_id` y `provider_name`.

En la práctica con ejemplo, `example_job_id` identifica la pinchadura del auto y `example_moto_job_id` el service de la moto. Para consultar `GET /api/jobs/:id` se necesita una sesión con acceso a ese pedido. Conocer el UUID no otorga permisos.

Si el alta o el abono tienen importe positivo, presentá ambas tarifas al prestador. Una vez aceptadas, enviá `terms_at` con el valor exacto de `settings.updated_at`. Ante HTTP 409 por cambio de tarifa, solicitá una nueva aceptación. La plataforma conserva las condiciones del alta y no realiza un débito.

## Operación del prestador

| Método y ruta | Entrada | Respuesta |
| --- | --- | --- |
| `POST /api/profile` | Ficha completa con `zone_id`, `lat`, `lon`, `radius_km` de 1 a 500, `services` con al menos una clave del catálogo, `vehicle_types`, `transport`, `schedule` de 2 a 160 caracteres, `available` y `bio` opcional de hasta 400 | `{ok, approved}` |
| `GET /api/account` | Solo el prestador de la sesión, incluso con la ficha suspendida | `{ledger, exemptions, balance, subscription}` |
| `POST /api/exemptions` | Prestador aprobado. `phone` del conductor registrado y `evidence` de 3 a 1.000 caracteres | `{"ok":true}`. La acreditación queda pendiente de revisión |

La ficha distingue los vehículos que atiende el prestador (`vehicle_types`, lista con `car`, `moto` o ambos) de su medio de llegada (`transport`, uno entre `moto`, `car`, `van`, `tow` y `other`). Un técnico que llega en moto puede hacer service de autos y motos. Esa movilidad excluye `tow` de sus servicios.

Por compatibilidad, si un cliente anterior omite ambos campos al crear una ficha que solo ofrece servicios entre `tire`, `battery`, `mechanic` y `tow`, recibe `["car"]` y `unspecified`. En una edición, omitir un campo conserva su valor. Si el prestador atiende motos u ofrece cualquiera de las otras ocho categorías, debe tener un medio de llegada declarado.

La ficha inicial requiere aprobación. Cambiar la localidad, los servicios, los vehículos atendidos o la movilidad obliga a una nueva revisión. Si el prestador tiene trabajos asignados sin finalizar ni cancelar, el servidor rechaza esos cambios con HTTP 409. La ubicación de referencia debe quedar dentro de la localidad activa. `schedule` es texto informativo y `available` determina la disponibilidad manual.

`subscription` contiene la fecha de alta `created_at` y las condiciones originales en `terms`, o vale `null` si no hay registro. Para conocer la tarifa vigente consultá `settings` en `GET /api/state`. El historial completo de versiones está reservado a administración.

## Pedidos y presupuestos

`GET /api/jobs` devuelve `{jobs}`, del más reciente al más antiguo. El conductor ve sus pedidos. El prestador aprobado ve sus asignaciones y los pedidos abiertos compatibles con su cobertura, actividad, servicios y tipos de vehículo. Si pierde la aprobación, recibe una lista vacía y HTTP 403 al consultar o modificar un pedido por identificador. Administración puede ver todos.

`GET /api/jobs/:id` devuelve `{job, quotes, contract, events, messages, review, incidents}`. Reemplazá `:id` por el identificador del pedido. Los campos `contract` y `review` pueden ser `null`. Las ofertas incluyen nombre, puntaje medio o `null`, cantidad de reseñas, conceptos, demora, `transport`, `base` y `total`.

La oferta conserva el medio de llegada de la ficha al cotizar. Si el cliente envía otro en el cuerpo, el servidor lo ignora. Para el conductor de un pedido abierto, `can_accept` indica si cada oferta sigue disponible en esa consulta. Si cambió la movilidad o el prestador perdió la habilitación, la oferta sigue visible con `can_accept = 0`. La aceptación revalida la ficha y rechaza una propuesta incompatible con HTTP 409.

Antes de la contratación, cada prestador ve el resumen del pedido con tipo, modelo, descripción, localidad y distancia redondeada al kilómetro. Solo puede leer su propia oferta. El domicilio, las coordenadas y el contacto se reservan para la asignación. El teléfono de la contraparte aparece en `job.counterparty_phone` para las partes de un servicio contratado sin cancelar. La visibilidad de los incidentes se limita al autor y a administración.

| Método y ruta | Actor y datos | Respuesta |
| --- | --- | --- |
| `POST /api/jobs` | Conductor. `zone_id`, `service`, `vehicle_type` (`car` o `moto`), `vehicle` de 2 a 100 caracteres, `description` de 3 a 800, `address` de 3 a 200, `lat` y `lon`. Opcionales `personal_provider_id` y `request_id` | `{id}` del pedido |
| `POST /api/jobs/:id/quotes` | Prestador habilitado. Seis importes enteros no negativos, `eta_min` de 1 a 1.440 y `note` de hasta 800 caracteres | `{id}` de la oferta |
| `POST /api/jobs/:id/accept` | Conductor titular. `quote_id` del mismo pedido y `payment` igual a `cash` o `transfer` según configuración | `{"ok":true}` |
| `POST /api/jobs/:id/status` | Actor autorizado para el cambio. `status` de destino. Al cancelar admite `cancel_reason` de 3 a 160 caracteres y `expected_status` para detectar cambios durante la confirmación | `{"ok":true}` |
| `POST /api/jobs/:id/messages` | Participante con contrato sin cancelar. `body` de 1 a 1.500 caracteres | `{id}` del mensaje |
| `POST /api/jobs/:id/incidents` | Conductor titular o prestador asignado. `body` de 3 a 1.500 caracteres | `{id}` de la incidencia |
| `POST /api/jobs/:id/review` | Conductor titular tras completar. `stars` entero de 1 a 5 y `body` opcional de hasta 800 caracteres | `{"ok":true}` |

### Catálogo de servicios

Leé `services` en `GET /api/state`. Usá una de sus claves en `service` para el pedido y una lista de claves en `services` para la ficha. Las doce categorías admiten `car` y `moto` según los vehículos que atiende el prestador.

| Clave | Servicio |
| --- | --- |
| `tire` | Gomería móvil |
| `battery` | Auxilio de batería |
| `mechanic` | Mecánica ligera |
| `tow` | Grúa y remolque |
| `maintenance` | Service a domicilio |
| `locksmith` | Cerrajería automotor |
| `fuel` | Combustible de emergencia |
| `parts` | Compra y entrega de repuestos |
| `electrical` | Electricidad automotor |
| `scan` | Escaneo computarizado |
| `wash` | Lavado a domicilio |
| `accessories` | Instalación de accesorios |

Enviá siempre `vehicle_type`. Solo `tire`, `battery`, `mechanic` y `tow` admiten omitirlo por compatibilidad. En ese caso se guarda `unspecified` y el pedido queda disponible para prestadores que atienden autos. El servidor no deduce el tipo del modelo escrito. El tipo forma parte de la comparación al reintentar un pedido.

En un pedido, `"service": "parts"` identifica la categoría. En un presupuesto, `parts` es el **importe de los repuestos en centavos**. Ese importe y los insumos de `materials` se excluyen de la base de comisión en todas las categorías.

Para el canal personal, copiá el `provider_id` del vínculo aprobado en `personal_provider_id` al crear el pedido. Solo ese prestador puede cotizar y se revalida el vínculo al aceptar. Si omitís el campo, la solicitud pertenece al marketplace, incluso si existe un vínculo previo.

### Reintentar un pedido sin duplicarlo

Generá un `request_id` UUID v4 para cada pedido nuevo. Si perdés la respuesta de `POST /api/jobs`, repetí los mismos datos con la misma clave y la misma cuenta de conductor. La API normaliza la clave a minúsculas y los textos a NFC sin espacios exteriores. Para el canal abierto admite `personal_provider_id` ausente, vacío o nulo.

| Caso | Resultado |
| --- | --- |
| Mismos datos y clave, incluso con envíos simultáneos | HTTP 200 con el mismo `{id}`. No se duplica la apertura ni se modifica el pedido, aunque ya haya avanzado o se haya pausado la zona. |
| Clave usada por ese conductor con otros datos válidos | HTTP 409. Revisá el historial antes de crear otro pedido. |
| Clave inválida o nula | HTTP 400. Un alta rechazada no consume una clave nueva. |
| Otro conductor usa la misma clave | La solicitud se evalúa para su propia cuenta, sin revelar el pedido ajeno. |
| Envío sin clave | Cada envío válido crea un pedido nuevo. |

La interfaz usa `crypto.randomUUID()` cuando está disponible. Conserva la clave durante el reintento de un mismo borrador y la cambia si se modifica el contenido enviado. Si recargaste la página o saliste del formulario, revisá tus pedidos antes de volver a enviar.

### Ejemplo de oferta

Enviá los seis conceptos aunque alguno valga cero. Si `extra` u `other` es positivo, `note` debe explicar el concepto con al menos tres caracteres.

```json
{
  "travel": 1000000,
  "labor": 2500000,
  "extra": 0,
  "materials": 0,
  "parts": 1500000,
  "other": 0,
  "eta_min": 24,
  "note": "Incluye el repuesto"
}
```

El conductor paga $50.000 al prestador. La base comisionable es $35.000 por desplazamiento y trabajo. Con la tasa inicial vigente y sin exención, la comisión es $3.500. Tras aceptar, el detalle devuelve `contract.total = 5000000`, `contract.base = 3500000` y `contract.commission = 350000`. `contract.terms` conserva la configuración aplicada, `exemption_id` y `exemption_reason`, que admite `personal`, `disabled`, `promotion` o `null`.

### Estados y concurrencia

El pedido nace en `open`. La aceptación lo pasa a `accepted`. El prestador asignado y aprobado avanza una etapa por vez a `en_route`, `arrived`, `working` y `completed`. Solo el último cambio genera el cargo en la cuenta corriente. El conductor puede pasar a `cancelled` desde `open` o `accepted`. Administración puede cancelar mientras el estado no sea terminal.

Solo se admite una propuesta por prestador y pedido, un contrato por pedido y una reseña por trabajo. Si dos aceptaciones o cierres compiten, una operación obtiene HTTP 409. Consultá otra vez el detalle antes de continuar.

## Administración

`GET /api/admin` requiere el rol `admin`. Devuelve `providers`, `incidents`, `exemptions`, `ledger`, `metrics`, `settings_history` y los últimos 100 registros de `audit`. Las métricas incluyen `jobs`, `open`, `drivers`, `completed`, `volume`, `commission` y `balance`. Volumen y comisiones corresponden a trabajos completados. El saldo contempla los pagos conciliados.

`settings_history` lista las versiones comerciales disponibles, desde la más reciente. Cada fila contiene los parámetros, `updated_at`, `actor_id` y `actor_name`. Los campos de autor son nulos en la versión inicial o en la que estaba vigente al migrar desde 001. El historial no reconstruye cambios anteriores a esa migración.

Las siguientes rutas requieren sesión `admin` y devuelven `{"ok":true}`. Consultá `/api/state` o `/api/admin` para recuperar los cambios.

| Método y ruta | Cuerpo y efecto |
| --- | --- |
| `POST /api/admin/approve` | `id` del prestador y `approved` para aprobar o suspender |
| `POST /api/admin/exemption` | `id` de la acreditación y `approved` para aprobar o revocar |
| `POST /api/admin/resolve` | `id` de la incidencia abierta y `resolution` de 3 a 1.000 caracteres |
| `POST /api/admin/payment` | `provider_id`, `amount` positivo hasta el saldo y `note` de 3 a 250 caracteres con la referencia única por prestador del pago ya verificado. Se asienta un abono negativo. Una referencia repetida produce HTTP 409 |
| `POST /api/admin/zones` | `name`, `department`, `province`, `country` de 2 a 90 caracteres cada uno. Incluí `lat`, `lon`, `radius_km` de 1 a 500 y `active`. Para editar, agregá `id` |
| `POST /api/admin/settings` | Enviá la configuración comercial completa. Incluí `expected_updated_at` para detectar cambios concurrentes. Cada aceptación de servicio posterior toma una copia de los valores vigentes |

```json
{
  "commission_bps": 1000,
  "commission_enabled": 1,
  "cash_enabled": 1,
  "transfer_enabled": 1,
  "free_registration": 1,
  "registration_cents": 0,
  "monthly_cents": 0,
  "promo_until": ""
}
```

`commission_bps` admite de 0 a 10.000 puntos básicos. Conservá al menos un medio de pago activo. `free_registration` debe coincidir con un importe de alta igual a cero.

Al objeto anterior agregale `expected_updated_at` con el valor exacto de `settings.updated_at` que leíste al abrir el formulario. El panel lo envía siempre. Si hay una versión más reciente, el servidor responde HTTP 409 sin guardar cambios. Volvé a consultar y revisá las diferencias. Por compatibilidad, la API acepta omitir el campo, lo que permite sobrescribir cambios concurrentes.

`promo_until` admite una cadena vacía para quitar la promoción o una fecha y hora UTC válidas con sufijo `Z`. Se requieren horas y minutos. Los segundos son opcionales y admiten de uno a tres decimales. Por ejemplo, `2032-02-29T18:45Z` se guarda como `2032-02-29T18:45:00.000Z`. El panel convierte la hora de Tucumán a UTC. La exención rige si la aceptación ocurre antes de ese instante.

## Diagnóstico de respuestas

| HTTP | Motivo habitual | Acción del cliente |
| --- | --- | --- |
| 400 | Datos inválidos o fuera de cobertura | Corregir campos |
| 401 | Credenciales inválidas o sesión ausente o vencida | Volver a iniciar sesión |
| 403 | Origen, servidor o permisos incorrectos | Verificar origen, sesión y rol |
| 404 | Ruta, recurso o pedido no visible | Refrescar la lista autorizada |
| 405 | Método HTTP no admitido | Usar el método indicado |
| 409 | Cambio concurrente, duplicado, estado o términos desactualizados | Consultar el estado y revisar la decisión |
| 413 o 415 | Cuerpo demasiado grande o tipo incorrecto | Reducir el tamaño o enviar JSON |
| 429 | Se alcanzó el límite de solicitudes | Esperar un minuto antes de reintentar |
| 500 | Fallo interno | Consultar el estado de la operación y los registros protegidos |

Los ejemplos ejecutables del circuito se encuentran en `test/flow.test.mjs`, `test/access.test.mjs` y `test/moto.test.mjs`. Las reglas económicas y los controles de acceso se amplían en [BUSINESS_RULES.md](BUSINESS_RULES.md) y [SECURITY.md](SECURITY.md).
