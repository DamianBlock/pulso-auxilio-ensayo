# DaleGo · Requisitos de producto

En Tucumán, quien maneja un auto o una moto puede pedir auxilio o un service a domicilio, comparar presupuestos y contratar a un prestador independiente. Cada prestador decide cuándo ofrecerse y cuánto cobrar. DaleGo coordina el encuentro y registra la comisión que corresponde por el servicio.

## Reglas comerciales confirmadas

| Regla | Criterio de aceptación |
| --- | --- |
| Lanzamiento en Tucumán, Argentina | Se pueden habilitar localidades y recibir solicitudes en la zona inicial. Los importes se muestran en pesos argentinos. |
| Independencia del prestador | Puede registrarse sin costo ni mensualidad inicial, definir precios y elegir a qué pedidos responder. |
| Elección del conductor | Recibir una propuesta no asigna un móvil. Solo el conductor que abrió el pedido puede elegir una de sus ofertas. |
| Pago directo | Las partes acuerdan efectivo o transferencia entre ellas. DaleGo no retiene el precio ni confirma la recepción del pago. |
| Comisión configurable | La tasa inicial es del 10 %. Administración puede cambiarla o suspenderla para el piloto. El cargo corresponde al prestador. |
| Base de cálculo | El desplazamiento, la mano de obra y los demás servicios autorizados integran la base. Los repuestos y materiales se suman al precio final y quedan fuera de la base. |
| Clientes propios | La exención por origen personal exige acreditar la relación previa. Ese vínculo no convierte en exenta cualquier contratación abierta. |
| Condiciones históricas | Debe poder consultarse qué importes y condiciones rigieron al contratar, aunque cambien los parámetros más adelante. |

### Dos pedidos para comparar presupuestos

En la práctica, la Honda Wave 110 necesita cambio de aceite y filtro y revisión de cadena a domicilio. El Fiat Palio tiene una pinchadura y necesita un cambio de rueda y una válvula. Taller Norte llega en moto para cualquiera de los dos trabajos. Auxilio del Cerro llega en camioneta.

| Vehículo a atender | Prestador | Llegada estimada | Precio final | Base | Comisión al 10 % |
| --- | --- | ---: | ---: | ---: | ---: |
| Honda Wave 110 | Taller Norte | 15 min | $35.000 | $20.000 | $2.000 |
| Honda Wave 110 | Auxilio del Cerro | 35 min | $34.000 | $19.000 | $1.900 |
| Fiat Palio | Taller Norte | 12 min | $58.000 | $43.000 | $4.300 |
| Fiat Palio | Auxilio del Cerro | 25 min | $50.000 | $35.000 | $3.500 |

El conductor paga el precio final directamente al prestador. Al completar el trabajo, el prestador debe a DaleGo la comisión pactada. Si correspondía una exención al contratar, la comisión es **$0** y el precio del servicio se mantiene.

## Cómo lo resuelve el piloto

Las siguientes decisiones permiten ensayar el circuito con datos ficticios. La solicitud original contenía fragmentos ilegibles que no se usan como requisitos.

### Servicios para autos y motos

El conductor puede elegir entre los [doce servicios del catálogo](API.md#catálogo-de-servicios). El piloto conserva la gomería móvil, el auxilio de batería, la mecánica ligera, la grúa con remolque y el service a domicilio. Estos son ejemplos para las siete categorías nuevas.

| Servicio | Ejemplo de solicitud de prueba |
| --- | --- |
| Cerrajería automotor | Perdí la llave de mi moto. |
| Combustible de emergencia | Me quedé sin nafta y necesito una entrega. |
| Compra y entrega de repuestos | Necesito un filtro de aceite para una Honda Wave 110. |
| Electricidad automotor | La luz de freno no enciende. |
| Escaneo computarizado | Se encendió un testigo y quiero consultar si pueden escanear este modelo. |
| Lavado a domicilio | Quiero un lavado exterior del auto. |
| Instalación de accesorios | Tengo un soporte para el celular y necesito que lo instalen en la moto. |

El prestador define qué categorías ofrece. Incluir una categoría en el catálogo no acredita que haya prestadores disponibles ni que cuenten con herramientas o habilitaciones específicas.

### Conductor

1. Elegí un servicio e indicá si es para un auto o una moto. Completá el modelo, la descripción, la localidad y la dirección. En la práctica local podés autorizar una lectura del GPS. Sin esa lectura, la búsqueda toma como referencia el centro de la localidad y la distancia puede ser imprecisa.
2. Revisá si querés un pedido abierto o uno dirigido a un prestador con vínculo aprobado. El segundo se ofrece exclusivamente a ese prestador. Crear un pedido abierto no garantiza que alguien cotice.
3. Compará los importes, el detalle del trabajo, cómo llega cada prestador, la demora estimada, la calificación y la cantidad de reseñas. Al confirmar, elegí un medio de pago habilitado. Solo entonces el prestador seleccionado puede ver los datos del encuentro.
4. Seguí el avance, conversá con quien te asiste y, si corresponde, informá una incidencia. Podés cancelar mientras el pedido esté abierto o aceptado. Una vez completado, podés dejar una reseña de una a cinco estrellas.

### Prestador

1. Indicá si atendés autos, motos o ambos. Por separado, elegí cómo llegás al lugar. Si vas en moto, podés hacer service a domicilio, pero no ofrecer grúa y remolque. Completá la ficha de servicios, localidad, radio, horarios y disponibilidad. Administración debe aprobarla. El horario es informativo y la disponibilidad se ajusta manualmente.
2. Consultá pedidos compatibles. Antes de contratar, la vista muestra la localidad y una distancia aproximada. Cada prestador ve su propia oferta. No incluyas datos personales en campos de texto libre.
3. Enviá un presupuesto por pedido con los conceptos separados y una demora en minutos. Los servicios adicionales explicados integran la base. Otros conceptos explicados quedan afuera. El conductor aprueba todo el desglose al elegir la propuesta.
4. Para un trabajo contratado, registrá la salida, la llegada, el inicio y la finalización en ese orden. El cierre crea un único movimiento por la comisión pactada, aun si es cero. Cancelar no genera cargo.
5. Consultá las condiciones de tu alta, los cargos y los pagos de tu cuenta corriente. Para un cliente propio, presentá evidencia del vínculo previo y esperá la revisión administrativa antes de que el conductor elija el canal personal.

### Administración

- Habilitá zonas, aprobá o suspendé fichas, revisá vínculos y resolvé incidencias. Una suspensión corta el acceso del prestador a los pedidos sin borrar saldos ni resolver los trabajos en curso.
- Configurá la comisión, la promoción y los medios de pago. Revisá en el historial qué condiciones cambiaron y quién las modificó. Si se fijan tarifas de registro o mensualidad para nuevas altas, el prestador debe aceptar la versión vigente. La aplicación conserva las condiciones de alta y carece de cobro recurrente automático.
- Conciliá pagos de comisiones comprobados por fuera de la aplicación. Cada pago requiere una referencia única para ese prestador y puede cubrir parte o la totalidad de su saldo.

## Qué hay que comprobar antes de operar

El piloto permite ensayar el flujo con identidades ficticias. La verificación de identidad, las distancias y tiempos reales, los procedimientos de asistencia ante incidentes y la recuperación del servicio requieren validación independiente. No hay despacho de emergencias, seguimiento continuo del móvil ni comprobación bancaria automática.

Consultá [las reglas comerciales](BUSINESS_RULES.md) para los casos límite, [el estado de las pruebas](PROJECT_STATUS.md) para saber qué se ejecutó y [la hoja de ruta](ROADMAP.md) para las verificaciones pendientes.
