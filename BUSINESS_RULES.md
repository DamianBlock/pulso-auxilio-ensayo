# Reglas comerciales de DaleGo

## Contrato económico

DaleGo intermedia entre el conductor y un prestador independiente. El prestador se registra gratis, sin abono obligatorio, define sus precios, decide qué trabajos cotizar y regula su disponibilidad. El conductor compara ofertas y elige a quién contratar. El trabajo se paga al prestador en efectivo o por transferencia. DaleGo no retiene el dinero ni verifica movimientos bancarios.

Cada precio se expresa en pesos argentinos. La API recibe enteros en centavos. La tasa se expresa en puntos básicos, donde 1.000 puntos equivalen al 10 %. Inicialmente se aplica esa tasa salvo que administración la modifique, suspenda el cobro o corresponda una exención acreditada.

| Concepto | Campo | Integra el precio | Integra la base |
| --- | --- | --- | --- |
| Desplazamiento | travel | Sí | Sí |
| Mano de obra | labor | Sí | Sí |
| Otros servicios autorizados | extra | Sí | Sí |
| Materiales | materials | Sí | No |
| Repuestos | parts | Sí | No |
| Otros conceptos aprobados | other | Sí | No |

El conductor aprueba los conceptos al aceptar la oferta completa. El servidor calcula el precio, la base y la comisión a partir de los conceptos individuales. La comisión corresponde al prestador y no se suma al precio mostrado al conductor. Las doce categorías usan la misma regla para autos y motos, cualquiera sea el medio de llegada del prestador.

En **Compra y entrega de repuestos**, por ejemplo, un filtro de $15.000, un traslado de $4.000 y una mano de obra de $2.000 suman $21.000. La base es $6.000 y la comisión al 10 % es $600. En las demás categorías, separá también los insumos, como el combustible entregado o los productos de lavado, en el rubro materiales.

Estos dos presupuestos de práctica muestran cómo se calcula la comisión en pesos argentinos. Auxilio del Cerro llega en camioneta para atender el auto. Taller Norte lleva las herramientas, el aceite y el filtro en moto para hacer el service a domicilio.

| Concepto | Gomería · Fiat Palio | Service · Honda Wave 110 |
| --- | ---: | ---: |
| Desplazamiento | 10.000 | 6.000 |
| Mano de obra | 25.000 | 14.000 |
| Materiales | 0 | 12.000 |
| Repuestos | 15.000 | 3.000 |
| Total que paga el conductor | 50.000 | 35.000 |
| Base | 35.000 | 20.000 |
| Comisión al 10 % | 3.500 | 2.000 |

## Precisión y vigencia

Administración puede consultar el historial de condiciones en **Reglas**. Al guardar, el panel comprueba que siga vigente la versión mostrada. Si otra persona guardó cambios, se debe actualizar y revisar los valores antes de intentarlo otra vez. El historial comienza con la configuración inicial o la que estaba vigente al actualizar una base anterior a la versión 002. Cada prestador puede revisar en **Mi cuenta** las condiciones con las que ingresó.

Los importes negativos, las fracciones de centavo y los valores que exceden la precisión entera segura del intercambio JSON se rechazan. La aritmética del servidor usa BigInt. La comisión se redondea al centavo más próximo una sola vez sobre la base total, con medio centavo hacia arriba. Por ejemplo, una base de cinco centavos al 10 % genera un centavo de comisión. Esta convención es una decisión de implementación revisable para contratos futuros.

Un servicio gratuito genera una comisión de cero. La exención conserva el precio y la base para el historial. Las condiciones vigentes al contratar quedan fijadas aunque la administración ajuste la tasa después.

Con la aceptación se guardan la propuesta elegida, sus importes, el medio de pago, las condiciones completas de administración vigentes y la causa de exención. La promoción se aplica hasta el instante UTC indicado, sin incluir ese instante. Una tasa de 0 % también produce comisión cero, aunque no exista una exención.

El piloto rechaza un contrato si el volumen acumulado de contratos sin cancelar excedería 9.007.199.254.740.991 centavos. Es el límite de representación exacta de enteros JSON en este cliente. Antes de ampliar la escala conviene pasar a importes decimales serializados como cadenas en toda la API y agregar saldos por período.

## Mi taller y el origen de cada trabajo

La agenda privada de cada prestador maneja trabajos y clientes propios, inclusive los contactos de WhatsApp o consultas mediante su QR. Se pueden registrar sin cuenta de cliente. No generan pedidos, contratos, exenciones ni cargos en el mercado. La comisión de cada versión está fijada en cero en la base. El cierre registra un ingreso declarado para la fecha del trabajo. Los gastos declarados se restan por fecha en la caja del taller y quedan fuera del saldo de comisiones de DaleGo. No se comprueba la cobranza.

Las consultas de la tarjeta requieren sesión de cliente para evitar mensajes anónimos. Convertir una consulta en ficha no crea un turno ni altera el origen de pedidos existentes. Si se usa el sistema de pedidos dirigidos de DaleGo, aplica el procedimiento siguiente.

## Cuándo se acredita un cliente propio en un pedido de DaleGo

1. El prestador aprobado identifica al conductor registrado por su celular y presenta evidencia del vínculo previo.
2. Administración valida la evidencia y aprueba el vínculo. La solicitud por sí sola no habilita la exención.
3. El conductor elige expresamente el canal personal al crear un pedido dirigido a ese prestador. Ningún otro prestador puede cotizarlo.
4. Se vuelve a validar la acreditación al contratar. Si fue revocada, el conductor puede cancelar y crear un pedido abierto nuevo. Un vínculo acreditado posteriormente nunca cambia un pedido abierto en el marketplace.

El sistema registra el canal elegido y la decisión administrativa. La evidencia la evalúa una persona. El sistema no puede verificar de manera independiente dónde se conocieron las partes. Si concurren varias causas de exención se registra primero el canal personal, luego la suspensión general y finalmente la promoción. La configuración completa queda disponible en el contrato.

## Operación del piloto

Las siguientes reglas de operación son decisiones de implementación. La parte ilegible del pedido original no permite atribuirle requisitos adicionales.

- La ubicación del pedido debe quedar dentro de una localidad activa. Pueden recibirlo prestadores aprobados y disponibles, con zona activa, radio suficiente y una ficha compatible con el servicio y el tipo de vehículo. Se usa distancia geográfica en línea recta, sin calcular ruta ni tránsito. El horario declarado es informativo. El prestador regula la disponibilidad manualmente.
- La ficha distingue qué vehículos atiende el prestador y en qué se traslada. Quien viaja en moto puede atender autos, motos o ambos y ofrecer service a domicilio. Con ese medio de llegada queda excluido el servicio de grúa y remolque. Para cambiar la localidad, los servicios, los vehículos que atiende o el medio de llegada, el prestador debe haber terminado los trabajos en curso. Administración debe volver a aprobar la ficha.
- Los pedidos anteriores sin tipo de vehículo siguen disponibles para prestadores que atienden autos. El service a domicilio y las siete categorías incorporadas en la versión 1.0.0-pilot.4 exigen indicar auto o moto. Para ofrecer esos servicios o atender motos, el prestador debe declarar cómo llega. Consultá el [catálogo completo](API.md#catálogo-de-servicios).
- Antes de la aceptación, cada prestador ve la localidad, la distancia redondeada al kilómetro, el vehículo, la descripción y solo su propio presupuesto. Las coordenadas exactas, dirección y datos de contacto quedan reservados. El filtro de teléfonos y correos en textos libres es parcial. Evitá incluir datos de contacto en la descripción o en la nota.
- Cada prestador puede cotizar una vez por pedido. Informa la demora estimada en minutos, separa conceptos y explica obligatoriamente todo monto en otros servicios u otros conceptos. Una cotización de cero pesos es válida. La contratación requiere elegir una oferta del mismo pedido y un medio de pago habilitado. Se vuelven a verificar disponibilidad, cobertura y aprobación. Las ofertas no se reescriben después.
- El conductor compara montos, demoras, medio de llegada y reputación. Cada oferta conserva el medio de llegada declarado al cotizar. Si al contratar difiere del que figura en la ficha, el conductor debe elegir otra oferta o iniciar un pedido nuevo. La calificación es el promedio de las reseñas de trabajos terminados de ese prestador. Se muestra también la cantidad de reseñas. Un prestador sin reseñas no tiene calificación.

| Estado posterior | Quién realiza la acción | Estado anterior permitido |
| --- | --- | --- |
| Abierto | Conductor | Nuevo pedido |
| Aceptado | Conductor | Abierto |
| En camino | Prestador contratado y aprobado | Aceptado |
| Llegó | Prestador contratado y aprobado | En camino |
| En trabajo | Prestador contratado y aprobado | Llegó |
| Completado | Prestador contratado y aprobado | En trabajo |
| Cancelado | Conductor | Abierto o aceptado |
| Cancelado | Administración | Cualquier estado sin cierre ni cancelación previa |

Cada cambio de estado queda registrado con actor y fecha. Una contratación o un cierre concurrentes tienen un solo ganador. Cerrar el servicio registra la declaración del prestador. El cierre no demuestra que el conductor haya pagado. El conductor puede dejar una sola reseña de 1 a 5 estrellas tras completar el servicio.

Una vez contratado el trabajo, las dos partes pueden conversar dentro de la plataforma. La cancelación bloquea mensajes nuevos y retira el teléfono de contacto y la ubicación precisa de la vista del prestador. Los mensajes anteriores permanecen en el historial y administración puede consultarlos. Cada participante puede denunciar un incidente. Su contenido y resolución se muestran únicamente a quien lo informó y a administración.

Una ficha suspendida o pendiente de aprobación no recibe pedidos y pierde acceso a los detalles, conversaciones y acciones de todos sus trabajos, incluso mediante enlaces anteriores. Mantiene su cuenta corriente. La suspensión conserva contratos y saldos, sin cancelar automáticamente las órdenes activas. Administración debe revisar si corresponde reactivar la ficha para continuar o cancelar el trabajo. Desactivar voluntariamente la disponibilidad, en cambio, permite terminar los trabajos contratados.

## Comisiones y conciliación

Solo la finalización genera el asiento de comisión, incluso si su importe es cero. Las cancelaciones no generan comisión. No se recalcula la tasa al cerrar. El saldo del prestador es la suma de cargos menos pagos conciliados.

Administración registra cada pago recibido con referencia después de comprobarlo por fuera del sistema. Se admiten pagos parciales hasta cubrir el saldo. El piloto no realiza débitos automáticos, no certifica transferencias y no garantiza la cobranza. Tampoco genera por sí solo facturas ni cobra abonos recurrentes. El precio de alta y la mensualidad se inicializan en cero. Si se configuran valores positivos se registra la aceptación de las condiciones vigentes al dar de alta nuevos prestadores.

Para el piloto conviene revisar a diario trabajos cerrados, cancelaciones posteriores a la aceptación, incidencias, uso del canal personal y saldos pendientes. Antes de escalar hay que definir conciliación de disputas, ajustes contables con trazabilidad, vencimientos y responsables de verificación.
