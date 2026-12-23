# DaleGo · Hoja de ruta

El primer objetivo es repetir el circuito completo con datos ficticios y comprobar los saldos. Para incorporar personas reales todavía hay que validar la operación, la privacidad y el entorno. Las etapas siguientes son una propuesta de trabajo. Los resultados de cada ensayo se registran en [PROJECT_STATUS.md](PROJECT_STATUS.md).

## 1. Repetir el circuito local

Usá la demo en memoria. En cada ensayo, anotá el perfil, la acción, el resultado esperado y el observado. No uses información de clientes.

| Escenario | Resultado que permite avanzar |
| --- | --- |
| Se reenvía el mismo pedido desde el mismo borrador con una clave de reintento | Los dos envíos recuperan el mismo identificador y solo se registra una apertura. |
| Dos prestadores cotizan el mismo pedido | El conductor compara ambas propuestas. Cada prestador ve únicamente la suya y la ubicación aproximada. Solo el seleccionado accede al punto de encuentro. |
| La comisión cambia después de aceptar | El contrato y el cargo al cierre conservan el cálculo anterior. Una nueva contratación usa la tasa vigente. Administración puede identificar cada versión. |
| Un cliente propio crea dos pedidos, uno personal y otro abierto | Con el mismo prestador, la comisión activa y sin promoción, solo el pedido dirigido con acreditación previa queda exento. |
| Se intenta aceptar dos ofertas o cerrar dos veces | Queda un contrato, un cierre y un único cargo. Ante una cancelación admitida, no se genera cargo. |
| Se registra un pago parcial | El saldo se reduce exactamente por lo conciliado. Repetir la referencia o superar el saldo se rechaza. |
| Se suspende un prestador durante un trabajo | El prestador pierde acceso al pedido y conserva su cuenta corriente. Administración puede evaluar el caso y resolver la continuidad. |

Ejecutá `npm run check` y `npm test` con Node 24.15 o compatible. Contrastá los resultados con [TESTING.md](TESTING.md). Separá las pruebas automáticas de las realizadas en navegador, los casos omitidos y los errores reproducibles.

## 2. Validar el uso en teléfonos y la atención en Tucumán

- Probá el recorrido del conductor y del prestador desde sesiones independientes. Revisá lectura de importes, formularios, navegación por teclado, recuperación al volver de otra pestaña y vencimiento de sesión.
- Compará el radio calculado con puntos de prueba sobre el límite de cada localidad. Ensayá GPS autorizado, permiso rechazado y uso del centro de la localidad. Revisá con los prestadores qué zonas podrían atender y cuál sería una demora razonable.
- Cortá la conexión después de enviar una acción y volvé a consultar el pedido antes de repetirla. Comprobá que no se anuncie un envío sin confirmación del servidor.
- Definí quién interviene si nadie cotiza, si un prestador se suspende durante un viaje o si se discute un cierre. Ensayá esas situaciones sin despachar móviles ni enviar mensajes externos.

**Resultado esperado.** Un registro por dispositivo y escenario, con las fallas corregidas o explicitadas. El equipo debe poder resolver un pedido sin respuesta y un incidente simulado sin modificar el historial económico.

## 3. Preparar un ensayo técnico aislado

Esta etapa requiere un entorno autorizado. Las instrucciones de [DEPLOYMENT.md](DEPLOYMENT.md) y [SECURITY.md](SECURITY.md) cubren la preparación y los controles.

1. Validá la imagen, las dependencias y las migraciones sobre una base descartable con PostgreSQL y PostGIS. Probá tanto una instalación limpia como una actualización con contratos existentes.
2. Repetí las verificaciones de cobertura, privacidad, concurrencia y saldos detrás del proxy HTTPS. Comprobá que estén deshabilitados los accesos de práctica.
3. Ensayá una restauración en otra base aislada. Compará versiones de condiciones, contratos, movimientos y saldos. Registrá cuánto demoró la recuperación.
4. Revisá los procesos de validación de identidad, recuperación de cuentas, acceso administrativo y tratamiento de ubicaciones, contactos y conversaciones. Comprobá que el monitoreo permita detectar errores sin registrar datos personales.

**Resultado esperado.** Evidencia de cada prueba con fecha, entorno, limitaciones y responsables. La ejecución local con SQLite por sí sola no permite dar por aprobado este ensayo.

## 4. Evaluar una apertura controlada

La publicación y la convocatoria de prestadores o conductores requieren autorización explícita. Antes de abrir, definí cobertura, horarios de soporte, responsables de conciliación y criterios para pausar el piloto. Acordá qué evidencia basta para acreditar clientes propios y cómo resolver un movimiento incorrecto conservando el asiento original.

Durante una prueba autorizada, conviene medir qué proporción de pedidos recibe ofertas, cuánto tarda la primera cotización y cuántos pedidos terminan, se cancelan o quedan con incidentes. Revisá por separado el valor de los trabajos completados, las comisiones generadas, los pagos conciliados y el saldo pendiente. Las metas y el período de medición quedan por acordar.

La expansión a más localidades depende de los resultados de atención y capacidad. Antes de cambiar la arquitectura, medí la demora de las escrituras, la consulta de pedidos cercanos y el volumen de los listados. Si esos datos muestran un problema, evaluá consultas espaciales para los listados, paginación y bloqueos por recurso, con pruebas que vuelvan a demostrar la unicidad de contratos y cargos.
