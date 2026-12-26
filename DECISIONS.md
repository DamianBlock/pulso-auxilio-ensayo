# Decisiones de DaleGo

Actualizado el 26 de diciembre de 2026. Este registro separa lo solicitado de las decisiones tomadas para poder ensayarlo. Se basa en el proyecto disponible y en el alcance legible. No se atribuyen requisitos a los fragmentos ilegibles.

## Formulario del ensayo

El mapa permite señalar el vehículo sin habilitar GPS. Si el usuario lo pide, se sigue la posición del navegador en primer plano hasta revisar, detener, cambiar la localidad, mover el punto o salir. Al confirmar se envía un solo punto a la práctica aislada. No se guarda una trayectoria. Los mapas solicitan imágenes de la zona visible a OpenStreetMap. La sugerencia de calle usa Photon con el punto redondeado a cuatro decimales al obtener la primera posición o al buscar la dirección. Se admite edición y referencia manual. Estos servicios requieren Internet.

Los motivos se resuelven en el navegador. El conductor puede descartar un borrador y cancelar un pedido abierto o contratado con un motivo editable. Tras el inicio del viaje se conserva la revisión administrativa. La cancelación usa el historial de auditoría existente, sin cambiar los esquemas ni las reglas de comisión.

## Alcance confirmado

- Marketplace de asistencia vehicular para Argentina con inicio en Tucumán. Prestadores independientes. El conductor compara y elige. Se contemplan geolocalización, seguimiento, comunicación, reputación, incidencias y métricas.
- Se incluye a quienes se desplazan en moto para hacer service a domicilio.
- Se suman cerrajería automotor, combustible de emergencia, compra y entrega de repuestos, electricidad automotor, escaneo computarizado, lavado a domicilio e instalación de accesorios. Se solicitó una demo en la nube para probar desde el celular.
- Alta gratuita y sin abono obligatorio al inicio. Pago directo en efectivo o transferencia. Comisión inicial del 10 %, configurable y desactivable, sobre desplazamiento, mano de obra y otros servicios autorizados. Los materiales y repuestos se excluyen de la base.
- Los clientes propios necesitan acreditación del origen personal. Hay que conservar condiciones y parámetros históricos. Ver [BUSINESS_RULES.md](BUSINESS_RULES.md).
- Se conserva el nombre DaleGo y la identidad del proyecto de esta carpeta. El formulario HTML de borradores de WhatsApp sigue separado. Esta versión no envía mensajes externos.

## Implementación del piloto

| Decisión | Motivo y consecuencia |
| --- | --- |
| Una aplicación web y una API del mismo origen con tres roles | El conductor y el prestador ven el mismo servicio desde perspectivas distintas. Administración revisa sin intervenir como parte. El servidor filtra permisos por persona y recurso. |
| Node.js 24.15 con módulos nativos en desarrollo | Permite ejecutar la práctica sin instalar dependencias. El adaptador alternativo requiere `pg` y una instalación de PostGIS preparada por separado. |
| Práctica en SQLite en memoria, persistencia por separado | La opción `--example` requiere `--demo` y respeta su límite de acceso local. El recorrido HTML permite comparar dos presupuestos precalculados por pedido, tanto para el service de una Honda Wave 110 como para la pinchadura de un Fiat Palio. |
| Doce servicios y siete localidades configuradas | Los radios y tiempos son de práctica. La ubicación sin GPS usa el centro de la localidad. Las nuevas categorías usan la selección por servicio y vehículo, el presupuesto desglosado y las mismas reglas de comisión. Cada prestador debe agregar las nuevas especialidades a su ficha y esperar la aprobación. |
| Vehículo a atender y medio de llegada por separado | El pedido identifica el vehículo del conductor. La ficha indica qué vehículos atiende el prestador y cómo llega. Un mecánico que viaja en moto puede atender autos, motos o ambos. Se excluye grúa y remolque si llega en moto. La comisión se calcula igual en todos los casos. |
| Compatibilidad desde la migración 003 | Los pedidos anteriores conservan el tipo sin informar. Al buscar prestadores se consideran compatibles con quienes atienden autos. Las fichas anteriores quedan habilitadas solo para autos, sin inferir cómo se desplaza el prestador. Los presupuestos anteriores conservan el medio de llegada sin informar. |
| Aprobación manual y canal personal explícito | Permite revisar la evidencia y evita eximir un pedido abierto por la sola existencia del vínculo. Se comprueba de nuevo al contratar. |
| Contratos y asientos conservados | Se congela la oferta al aceptar y se registra el cargo al completar. Todas las cantidades de la API son centavos enteros seguros. Los productos se calculan con `BigInt` y se redondea una vez, con medio centavo hacia arriba. |
| Historial desde la migración 002 | La versión de partida es la configuración inicial o la vigente al actualizar. Cada nueva escritura guarda el autor y la versión. No se completan retrospectivamente cambios que no constan. La interfaz rechaza la edición de una versión vencida mediante `expected_updated_at`. |
| Un identificador de reintento por conductor y borrador | Si se pierde la respuesta, la misma clave con los mismos campos devuelve el pedido original. La clave vive en memoria del navegador. Cambiar los datos o abrir otro formulario puede generar un nuevo pedido. |
| Escrituras serializadas y consultas periódicas | Simplifican la contratación y el cargo único para esta escala. Falta medir el rendimiento con carga. La vista activa consulta cambios cada 12 segundos en pantallas seleccionadas. |
| Prueba desde el celular separada de la operación | La autorización de publicación se limita al piloto. Los ensayos usan identidades ficticias y datos descartables. No se despachan móviles ni se realizan cobros o envíos de mensajes externos. La disponibilidad y los límites de las pruebas se registran en [PROJECT_STATUS.md](PROJECT_STATUS.md). |

## Decisiones abiertas

Corresponde definir con el operador qué acredita el vínculo personal, cómo interviene soporte si nadie cotiza, cómo concilia un cierre disputado, quién autoriza un ajuste contable y cuánto se conservan los datos. La [hoja de ruta](ROADMAP.md) ordena estas verificaciones. La referencia vigente para integraciones es [API.md](API.md).
