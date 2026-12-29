# Estado de DaleGo

## Captación del interior y mapa de Tucumán · 29 de diciembre de 2026

La versión 1.0.0-pilot.16 incorpora el mapa interactivo de los 17 departamentos en Administración → Captación, con filtros por área, corredor, departamento, localidad y asistencia móvil. El catálogo permite 49 localidades y zonas. El grupo Interior excluye las cuatro zonas iniciales. Los corredores representan accesos de referencia. El mapa se dibuja localmente a partir de [la lámina vial de RIDES](https://rides.producciontucuman.gob.ar/wp-content/uploads/2025/05/Distribucion-de-la-Red-Terciaria-Prov.-de-Tucuman.pdf). Los conteos reflejan los filtros y permiten comparar departamentos antes de elegir uno para ver sus fichas. El botón Móvil confirmado muestra solamente confirmaciones explícitas de fichas en etapa Verificado. Para filtrar también la agenda se usa Asistencia móvil → Confirmada. Cambiar de etapa borra la confirmación. No se modifica la cobertura de pedidos.

Se seleccionaron 150 candidatos en 41 localidades de 15 departamentos, tras depurar 217 referencias comerciales y cotejar los teléfonos con la agenda previa. Fuentes individuales en las fichas. Ningún nombre, teléfono ni dirección de la carga se incorpora al código. Quedan por verificar la vigencia de cada publicación, la cobertura real, los tramos y los horarios. La publicación de teléfono o WhatsApp no otorga permiso de contacto. No se enviaron mensajes ni se activaron cuentas.

La migración 011 de SQLite y PostgreSQL conserva las fichas y sus permisos, amplía las localidades permitidas y suma mobile_since. En la base principal se requiere UPDATE de esa columna para el rol de aplicación, sin autorización general de edición. Ensayo PostgreSQL con 100 registros ficticios previos y 150 adicionales, una confirmación de prueba y reversión al esquema original de la rama aislada. En Node 24.15.0 pasaron npm run check y las 253 pruebas, sin omitidas. La previsualización por localhost agotó el tiempo de espera. Comprobar el resultado del despliegue por separado.

## Mi taller y controles del piloto · 29 de diciembre de 2026

**1.0.0-pilot.15 · esquemas 009 y 010.** La agenda privada, clientes, consultas del QR, turnos, presupuestos PDF, historial, recordatorios y caja corresponden a cada prestador. Los trabajos propios se guardan en tablas separadas, con restricción de comisión cero y sin asientos del mercado. La tarjeta pública requiere una acción voluntaria y ficha habilitada. Al retirarla se invalida su enlace. Las consultas desde la app Cliente requieren sesión y no producen pedidos.

Se integran también la gestión de permisos de [captación](GUIA-GOMERIAS.md), la bandeja de privacidad, documentos de ensayo con vencimiento, presupuestos de pedidos y adicionales con aceptación del cliente. Ver [operación y datos](README-LEGALES.md), [API](API.md), [migraciones](MIGRACION-009.md) y [pruebas de recuperación](ENSAYO-RECUPERACION.md). Sin cambios en las tasas para pedidos intermediados.

**Validaciones.** Node 24.15.0, npm run check correcto y 247 de 247 pruebas de npm test sin omisiones con SQLite descartable y HTTP interno. Ensayo de migraciones en la rama aislada de PostgreSQL con PostGIS, del esquema 006 al 010, un contrato y un movimiento preservados y $1.234,60 de trabajo ficticio con comisión cero. Se deshizo el ensayo en la misma transacción y se confirmó el retorno a 006. Lectura con OpenCV de 16 QR sintéticos en tres tamaños.

**Límites.** Falta la prueba completa con dos teléfonos físicos y la restauración de PostgreSQL. Los avisos de taller se consultan en la app y se exportan de forma manual al calendario. Los PDF pueden sustituir caracteres fuera de WinAnsi por signos de pregunta. Piloto con datos ficticios, sin pagos, mensajes automáticos a contactos ni despachos de auxilio reales. Las decisiones profesionales siguen pendientes.

## Captación privada de prestadores · 29 de diciembre de 2026

**1.0.0-pilot.14** · /admin#captacion usa la sesión del titular y las aceptaciones vigentes. La agenda separa datos comerciales y cuentas operativas. La migración 008 crea la tabla y las validaciones en ambos motores. La carga se realiza por fuera del repositorio. Usar una sola ficha por teléfono. El rol de aplicación requiere SELECT e INSERT y UPDATE solo sobre stage, notes, followup, revision y updated_at. La migración se aplica con el propietario antes de iniciar esta versión.

Los filtros cubren zona de interés, rubro, etapa, canal y seguimientos. Hay alta manual, notas y revisión optimista. No contactar bloquea enlaces y nuevas fechas. WhatsApp abre un borrador individual, sin enviar ni cambiar la etapa. Verificar permiso, teléfono, cobertura y atención móvil. Un local puede estar fuera del área y publicar que llega a ella. Las fichas nunca habilitan prestadores.

Con Node 24.15.0 y SQLite descartable pasaron npm run check y 217 de 217 pruebas de npm test tras aislar el envío del formulario. Se probaron el rechazo de accesos sin sesión, de clientes y de conductores, los duplicados, fechas, fuentes, filtros, bloqueo y ediciones obsoletas. Se verificaron nuevamente la sintaxis y dos pruebas de interfaz después de ajustar el aviso de contacto. Sin envíos externos ni validación de la vigencia de las líneas. El navegador no pudo abrir la vista local. Queda pendiente la prueba visual desde un teléfono con sesión del titular.

## Acceso del titular en /admin · 28 de diciembre de 2026

**1.0.0-pilot.13** · La dirección de entrada e inicio de DaleGo Gestión en el piloto es /admin. Las variantes /admin/, /gestion y /gestion/ redirigen a esa dirección. Se mantuvieron el identificador de la PWA, la URL del manifiesto y los íconos. El reintento sin conexión vuelve a /admin. La portada, Cliente y Conductor siguen sin publicar el acceso. Se conserva la sesión administrativa y la autorización de la API por rol y recurso.

Con Node 24.15.0 pasaron npm run check y 214 de 214 pruebas de npm test con datos de prueba. Se verificaron las redirecciones, rutas inválidas, el rechazo de canales de administración no válidos, la instalación simulada y la ausencia de acceso al panel en la demo. No se comprobó la actualización de un ícono instalado en un dispositivo físico.

## Menú y navegación móvil por perfil · 28 de diciembre de 2026

**1.0.0-pilot.12** · En Cliente y Conductor se adaptó la navegación de Mueve a las funciones del piloto. El menú lateral incluye cuenta, avisos, privacidad y salida. La barra inferior en celulares y en modo instalado responde a toques para conservar el desplazamiento del mapa. Antes del ingreso muestra Inicio, Ingresar, Registro y Ayuda. El acceso de Gestión conserva su propia instalación y requiere la cuenta del titular.

Cliente separa Inicio, Pedidos, Historial y Ayuda. Conductor separa Pedidos, Historial, Ganancias y Mi ficha. El historial muestra trabajos terminados o cancelados por fecha de pedido, con rango inclusivo o últimas dos semanas según el día de Tucumán. Ganancias conserva datos simulados, comisiones y los límites de aprobación de la ficha. Se reutilizan las consultas existentes, sin cambiar la API ni la base.

Con Node 24.15.0, npm run check pasó sobre 79 archivos de JavaScript y npm test aprobó 214 de 214 pruebas con datos de prueba. Se cubrieron los menús por rol, el acceso con acuerdos pendientes, la separación de pedidos, el filtro de fechas y los casos de cuenta incompleta. Las vistas con sesión se probaron por código con datos ficticios. No se instalaron aplicaciones en un teléfono físico ni se probaron pagos o viajes reales.

## Correo transaccional con Brevo · 28 de diciembre de 2026

**1.0.0-pilot.11** · El servidor de DaleGo Piloto usa la API HTTPS de Brevo para el alta, la vinculación de una cuenta anterior y la recuperación de contraseña. Se actualizó el aviso de privacidad, de modo que las cuentas anteriores deben revisar la nueva versión. Se conservan los permisos de Gestión, la aprobación de prestadores, la vigencia del código por diez minutos y los respaldos. No se requieren migraciones.

Configurá juntas DALEGO_BREVO_API_KEY y DALEGO_BREVO_FROM en el entorno del servicio. El remitente es una dirección verificada sin nombre ni corchetes. Usá una clave propia con los permisos mínimos necesarios para enviar correo transaccional. Los envíos llevan el nombre DaleGo Piloto y una etiqueta por propósito. La cuenta del proveedor comparte el cupo, los permisos de red y el historial entre sus claves. No se usan credenciales genéricas ni las de Resend. Sin ambas variables siguen disponibles la invitación y el respaldo. Una configuración parcial impide el arranque. Si Brevo rechaza un envío, se invalida el código. La recuperación conserva su respuesta genérica para proteger la privacidad.

Pruebas locales con Node 24.15.0, SQLite descartable y variables ficticias presentes. Pasaron npm run check y las 208 pruebas de npm test sin omisiones. Se verificaron los tres mensajes, los errores del proveedor, el alta sin invitación, el cambio de contraseña y la invalidación de sesión y código. Estas pruebas usan un proveedor simulado. La aceptación de una solicitud por la API no acredita entrega en la casilla.

## Acceso y aplicación de Gestión · 28 de diciembre de 2026

**1.0.0-pilot.10** · Cliente y Conductor ofrecen Registrarme. Con el envío habilitado, el alta exige un código por correo y los acuerdos del perfil. Cada correo verificado corresponde a una sola cuenta. El prestador debe completar su ficha y recibir aprobación. El alta del único titular de Gestión sigue protegida con una invitación privada. Los textos actualizados se vuelven a presentar a las cuentas anteriores.

La recuperación con correo verificado usa un código de ocho dígitos por diez minutos y hasta cinco intentos. Al cambiar la contraseña se invalidan las sesiones y el respaldo anterior. Para vincular un correo a una cuenta previa, ingresá, tocá tu inicial y elegí «Vincular correo de recuperación». Los códigos pendientes de vinculación y recuperación se pierden si se reinicia la instancia. Las contraseñas tienen un control para mostrarlas u ocultarlas.

La integración inicial con Resend quedó en pausa en la versión 1.0.0-pilot.11.

Gestión tiene manifiesto e íconos propios en /gestion/ y ofrece instalación cuando el navegador la admite. Requiere conexión y sesión de administración. No se agregó un enlace público de gestión ni se cambiaron los esquemas.

Se ejecutaron npm run check y npm test con Node 24.15.0, SQLite descartable y correo simulado. Pasaron las 201 pruebas, sin omisiones. Se comprobó el rechazo de códigos erróneos, vencidos y de otro perfil, la revocación de sesiones, el alta sin invitación con PIN y el bloqueo de administración pública. Pendientes la entrega a una casilla real y la instalación en un dispositivo físico.

## Fotos de los 12 servicios · 28 de diciembre de 2026

**1.0.0-pilot.9** · Diez imágenes ilustrativas nuevas generadas con IA y doce miniaturas WebP. Se conservan las imágenes de grúa y service en moto. Las miniaturas suman 155.938 bytes y usan carga diferida. La portada permite ver el catálogo sin iniciar sesión, sin mostrar tarifas ni el ingreso de administración. Cada foto abre el servicio en Cliente y la selección se conserva al ingresar y al pasar por los acuerdos. El pedido todavía requiere completar el formulario y confirmar el envío.

Con Node 24.15.0 y SQLite descartable pasaron npm run check y las 181 pruebas de npm test. Se verificaron las imágenes de cada servicio, los filtros, el ingreso con y sin acuerdos pendientes y el rechazo de rutas inválidas. No se activó el GPS ni se generaron pedidos al elegir un servicio. Sin cambios en el esquema ni en los permisos.

## Service en moto y acceso de gestión · 28 de diciembre de 2026

**1.0.0-pilot.8** · La portada muestra al prestador en ruta con la caja de herramientas. La pantalla de Conductor y el pedido de service muestran el trabajo en la calle. La grúa conserva su imagen en los traslados. Las nuevas imágenes ilustrativas de IA pesan 185.014 bytes en conjunto.

La portada del piloto abre sin consultar sesiones. La ayuda solo solicita documentos sin credenciales. Gestión tiene un ingreso separado sin manifiesto de instalación y se conserva el acceso por invitación de un solo uso del titular. El servidor sigue validando rol, sesión y acuerdos para los datos y las operaciones. La separación de páginas no limita el acceso a un dispositivo concreto. Las invitaciones que genera el titular solo sirven para clientes o prestadores.

Pasaron npm run check y las 175 pruebas de npm test con Node 24.15.0 y SQLite desechable. Se incluyeron la navegación por enlaces antiguos, el rechazo de accesos de otros perfiles y la ausencia de gestión en la demo. Sin cambios de esquema ni de credenciales.

## Diseño móvil del piloto privado · 28 de diciembre de 2026

**1.0.0-pilot.7** · Tres imágenes ilustrativas de IA comprimidas en WebP. El inicio prioriza el pedido en curso. Los cuatro atajos dejan el motivo editable, con acceso al catálogo completo y al service a domicilio. El GPS es opcional y el traslado mantiene origen y destino separados. El cliente puede comparar presupuestos por precio, demora y calificación.

El prestador puede pausar pedidos, ver la distancia de los pedidos cercanos, cotizar y seguir los asignados. El resumen de hoy y de la semana en Tucumán toma los totales contratados y las comisiones registradas de la propia cuenta. Los importes son simulados, antes de gastos, y no acreditan cobros.

Verificación local con Node 24.15.0 y SQLite en memoria. Pasaron npm run check y npm test (173 pruebas). Incluye el recorrido con dos sesiones independientes, motivos, GPS simulado, grúa, presupuestos, comisiones y aislamiento entre prestadores. Sin cambios de esquema. Queda la prueba física de GPS e instalación en dos celulares. Usar datos de ejemplo.

## Aceptaciones del piloto privado · 28 de diciembre de 2026

- El registro por invitación de Cliente, Conductor y Administración exige términos y privacidad. Conductor también confirma documentación de prueba, tarifas y comisiones, y condiciones de prestación. No se marcan casillas por defecto.
- Las cuentas anteriores tienen que decidir al entrar, incluso con una sesión restaurada. Pueden salir sin aceptar. El servidor impide el acceso a las funciones de la cuenta hasta que confirmen. Se conservan la salida y la recuperación de acceso. La promoción es opcional y se cambia desde la inicial de la cuenta → Términos y privacidad. El piloto no envía publicidad.
- La migración 007 de SQLite y PostgreSQL incorpora constancias inmutables y un historial separado de elecciones promocionales. Guarda las frases de las casillas, los documentos, la fecha UTC, el perfil y la configuración comercial aplicable. Cada cambio de los textos genera otra versión. No se asignan aceptaciones retroactivas.
- Esta entrega es para simulación con datos de ejemplo. Antes de utilizar información real, completar identidad y domicilio del responsable, canal formal de contacto y plazos de conservación, y revisar las transferencias internacionales y los textos con asesoramiento legal.

Con Node 24.15.0 en Windows pasaron `npm run check` y las 163 pruebas de `npm test`, con SQLite descartable. En una rama temporal de Neon se verificaron la migración 007, el alta de constancias de dos perfiles y el historial de elecciones con el rol de aplicación. La rama temporal fue eliminada. La prueba automática usa dos sesiones independientes. Falta validar este recorrido en celulares físicos.

## Historial anterior

**26 de diciembre de 2026 · 1.0.0-pilot.4 · Ensayo con datos ficticios.** Antes de continuar, leé [DECISIONS.md](DECISIONS.md) y [AGENTS.md](AGENTS.md). La [guía de inicio](README.md) permite probar los tres roles.

## Formulario de auxilio · 26 de diciembre

El pedido de auto o moto incluye un mapa de calles con zoom y selección manual. **Usar GPS en vivo** habilita el seguimiento en el formulario. Se detiene al ajustar el punto, cambiar de localidad, revisar, salir u ocultar la pantalla. Photon recibe un punto redondeado al obtener la primera posición y al pedir la búsqueda de calle. Si falta la calle, se puede editar la referencia o usar las coordenadas. OpenStreetMap requiere conexión.

Cada uno de los 12 servicios ofrece cuatro botones de motivos. Tocá uno para completar el texto. Se puede descartar el borrador o cancelar con confirmación y motivo editable mientras se buscan propuestas o antes de la salida del prestador. Después de la salida corresponde informar un problema. No se agregaron rutas ni cambios de esquema.

En Windows con Node.js 24.15.0, `npm run check` verificó 44 archivos JavaScript, 7 localidades, 19 recursos públicos, 14 guías y SQLite en memoria. `npm test` aprobó 95 de 95 pruebas, sin omisiones. Se usaron bases desechables, solicitudes HTTP internas, eventos de interfaz y lecturas de GPS simuladas.

Esta actualización de la demo parte de la revisión `66d757f` y se prepara en la rama `ensayo-mapa-movil`. El piloto con registro queda separado. Para verificar el despliegue se deben comprobar la carga de calles por HTTPS, las sugerencias y la cancelación. Queda por validar el GPS y la precisión de las direcciones en un teléfono físico. No se probaron PostGIS ni Docker en esta revisión.

## Cambios y verificación inicial de pilot.4 · 22 de diciembre

Se incorporaron cerrajería, combustible de emergencia, compra y entrega de repuestos, electricidad, escaneo, lavado e instalación de accesorios. El catálogo de 12 servicios y los filtros de ficha funcionan para auto y moto. Un prestador que llega en moto no ofrece remolque. Los dos motores guardan las claves como texto sin enumeración SQL, por lo que no hizo falta alterar el esquema.

El [recorrido móvil](PULSO-Auxilio-Movil.html) usa resultados precalculados y funciona sin red. La app completa admite un modo separado de ensayo HTTPS con `npm run ensayo`. Cada navegador usa perfiles ficticios y su propia base SQLite en memoria durante una hora como máximo. Permite cotizar a mano o simular las propuestas de los prestadores habilitados. No procesa pagos ni suscripciones.

| Control en Windows con Node.js 24.15.0 y npm 11.12.1 | Resultado |
| --- | --- |
| `npm run check` | Aprobado. 37 archivos de JavaScript, 7 localidades, 11 recursos públicos, enlaces de 14 guías, SQLite en memoria y presencia de los scripts PostGIS. |
| `npm test` | 79 pruebas aprobadas, sin omisiones, con SQLite descartable y HTTP interno. Se cubren aislamiento de dos visitantes, caducidad, permisos, teléfono simulado, cambio de vehículo y cierre con comisión. |
| `npm run movil` | HTML reproducido con el mismo contenido byte por byte. Prueba de 118 pantallas con enlaces internos, 24 combinaciones de vehículo y servicio, y 46 propuestas con cierre. |
| Despliegue | Configuración para la demo en [render.yaml](render.yaml). Quedó pendiente el acceso a la cuenta elegida. No se creó el servicio ni se modificaron los servicios existentes. |

Las pruebas del formulario usan una interfaz simulada. Queda pendiente la verificación en un teléfono real, el acceso HTTPS desde Internet, la validación del archivo de Render con su CLI y los ensayos de PostgreSQL con PostGIS y Docker. No hubo cobros, mensajes a terceros, despacho ni acceso a una base operativa.

## Registro anterior · 1.0.0-pilot.3

## Qué quedó integrado

- Solicitud, comparación, selección, comunicación interna, avance, reseña, incidencias, acreditación personal, comisiones y pagos conciliados. Perfiles de conductor, prestador y administración sobre la misma base.
- El prestador indica qué vehículos atiende y en qué se traslada. Puede ir en moto a hacer un service a domicilio de un auto o de otra moto. El piloto excluye grúa y remolque si el prestador llega en moto. Cambiar el transporte o los tipos atendidos exige una nueva aprobación y queda bloqueado durante un trabajo asignado.
- El conductor elige auto o moto, compara las propuestas y ve cómo llega cada prestador. Si la movilidad cambia, la oferta anterior permanece visible sin opción de contratación. El servidor vuelve a validar al aceptar.
- Inicio de Windows con dos pedidos de ejemplo y [recorrido autónomo](PULSO-Auxilio-Recorrido.html) que abre en Moto. El recorrido usa resultados precalculados de cuatro ensayos ficticios. La demo completa usa API y SQLite en memoria. Ambos están separados de la operación persistente.
- La migración 003 incorpora el tipo del pedido, los vehículos atendidos, el medio de llegada del prestador y su copia en cada oferta. SQLite y PostgreSQL/PostGIS tienen scripts equivalentes. La migración conserva el texto de los pedidos anteriores sin inferir su tipo, y mantiene los contratos y movimientos.
- Migración 002 común y complementos de SQLite y PostgreSQL/PostGIS. Reintentos por conductor, historial de configuración, consulta de alta, control de edición simultánea, mejoras de GPS y de privacidad al cancelar o suspender.
- Se completó la documentación que faltaba, incluido este archivo. El formulario HTML anterior de borradores se mantuvo aparte. No se reconstruyeron los fragmentos ilegibles.

## Registro de verificación

Windows, Node.js v24.15.0, npm 11.12.1. Datos ficticios en memoria y bases SQLite temporales para persistencia, migración y restauración. Procedimiento en [TESTING.md](TESTING.md).

| Verificación | Resultado |
| --- | --- |
| Punto de partida | 29 de 29 pruebas internas aprobadas. `npm run check` no encontraba el script. Se creó y se validó también el rechazo de una referencia de icono inexistente en una copia aislada. |
| `npm run check` final | Aprobado. Se verificaron 29 archivos JavaScript, 7 localidades, SQLite en memoria, portada, 11 recursos públicos, correspondencia de scripts de migración y enlaces internos en 14 guías. |
| `npm test` final | 58 de 58 aprobadas, sin omisiones, fallos ni cancelaciones. Se usaron HTTP interno con streams y SQLite descartable. La prueba optativa de PostgreSQL no se registró porque se ejecutó sin conexión a ese motor. |
| Prestador en moto | Se probó desde la aprobación hasta el cierre de un service de auto. También se probaron service de moto, canal personal, filtros por vehículo, rechazo de remolque, cambios de ficha y propuestas desactualizadas. |
| Ejemplos preparados | Se comprobaron ambas alternativas de cada pedido. En el auto, comisiones de $3.500 y $4.300. En la moto, $1.900 y $2.000. Los $15.000 de aceite y filtro quedaron excluidos en las dos propuestas de service. |
| Migraciones SQLite | Se ensayaron actualizaciones de 001 y 002 a 003 en bases descartables. Se verificaron claves foráneas, integridad, conservación de contrato, cargo, oferta y reintento, e inmutabilidad de tipo y movilidad. |
| `npm run recorrido` | El HTML regenerado coincidió byte por byte con la copia anterior de esta versión. Pasaron las comprobaciones de enlaces en las diez pantallas, ausencia de formularios y resultados de las cuatro alternativas. |
| `Iniciar-Demo.cmd` | Se ejecutó el iniciador de Windows. Mostró las dos opciones y anunció escucha en 127.0.0.1, puerto 4310. Se detuvo al terminar la prueba. No se verificó un doble clic desde el Explorador. |
| Red y navegador | Se repitió `test/example.test.mjs` con `AUXILIO_TEST_NETWORK=1`. Los tres casos fallaron con `connect EACCES` hacia 127.0.0.1. Pasaron con HTTP interno. En los intentos de navegador, Edge agotó el tiempo de conexión y no se permitió abrir el HTML desde disco. Queda pendiente la revisión visual y de navegación en un equipo con acceso local. |

## Límites y próxima verificación

1. Repetir la prueba con sockets y el recorrido visual en una computadora que permita el acceso al servidor local. Comprobar en teléfonos la ubicación real, los permisos, la reconexión, la legibilidad y el intercambio entre sesiones. La prueba automatizada de GPS usa datos simulados.
2. PostgreSQL, PostGIS y Docker no estaban disponibles en la sesión. Solo se comprobó la presencia de los scripts alternativos. Faltan migraciones, permisos, respaldo, carga y funcionamiento por HTTPS en un entorno autorizado. No se validó la escala comercial.
3. Antes de operar, revisar [SECURITY.md](SECURITY.md), [DEPLOYMENT.md](DEPLOYMENT.md) y [ROADMAP.md](ROADMAP.md). Quedan pendientes la validación de identidad, los procesos de soporte, la protección y retención de datos, las disputas y los ajustes contables.
4. No hubo publicación, modificaciones de infraestructura, contacto externo, despacho ni movimiento de dinero. No se usaron bases operativas. No iniciar una operación real desde la demo.
