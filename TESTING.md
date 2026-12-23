# Pruebas de DaleGo

Para ver la última ejecución y los límites constatados, consultá [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Ejecución local reproducible

Usá Node.js 24.15.0 o compatible en la carpeta de `package.json`. Para correr solo la suite local en una sesión de PowerShell, usá estos valores de proceso. Ningún comando lee un archivo de configuración de operación.

```powershell
$env:PULSO_TEST_DATABASE_URL = ''
$env:AUXILIO_TEST_NETWORK = ''
node --version
npm run check
npm test
```

`npm run check` ejecuta el control sintáctico, revisa la configuración de zonas y tarifas, crea SQLite en memoria, verifica integridad y claves foráneas, contrasta las migraciones aplicadas con los archivos de ambos motores y sirve cada recurso estático por HTTP interno. Comprueba además los enlaces locales de los documentos principales. La presencia de los scripts PostGIS no demuestra que funcionen en ese motor.

`npm test` usa el servidor HTTP de Node con pares de streams en el mismo proceso. Se procesan solicitudes, encabezados, cookies, cuerpos, rutas, respuestas y transacciones reales. El transporte no abre puertos. Los casos de persistencia y migración crean archivos en directorios temporales exclusivos y los retiran al terminar. Los datos son ficticios.

## Cobertura

| Grupo | Qué se comprueba |
| --- | --- |
| [Acceso](test/access.test.mjs) y [suspensión](test/suspension.test.mjs) | Sesión, origen, tipo y tamaño del cuerpo, demo aislada, autorización por rol y recurso, cobertura, privacidad e incidencias. |
| [Dinero](test/money.test.mjs) y [flujo](test/flow.test.mjs) | Cálculo exacto, exenciones, promoción, canales de pago, cotización, contratación concurrente, eventos, chat, reseña, cargo único, pagos parciales y conciliación. |
| [Base](test/db.test.mjs) | Migración inicial, actualización de 002 a 003 con contrato, cargo y clave de reintento, WAL, remoción de datos de prueba, reinicio, copia SQLite con `VACUUM INTO`, integridad, retroceso, proximidad y registros protegidos. |
| [Condiciones](test/terms.test.mjs) | Actualización 001 a 003 con tarifas y alta sintéticas, reinicio, inmutabilidad, datos por rol, edición concurrente, reloj repetido y validación de fechas. |
| [Reintentos](test/retries.test.mjs) | Doble envío, normalización, clave opcional, aislamiento entre conductores, cambios de datos y recuperación después de contratar o pausar la cobertura. |
| [Paneles](test/panels.test.mjs) e [interfaz](test/ui.test.mjs) | Serialización de formularios, montos argentinos, escape de texto, borrador, GPS simulado, orden de ofertas, estados, cancelación y pérdida de acceso durante la edición. Se prueban funciones y nodos simulados, sin motor visual. |
| [Motos](test/moto.test.mjs) y [fichas](test/moto-panels.test.mjs) | Vehículo atendido, movilidad, filtro de pedidos, bloqueo de remolque, aprobaciones, reintentos, validez de ofertas y service con aceite y filtro. |
| [Catálogo](test/catalog.test.mjs) | Los siete servicios nuevos para autos y motos, autorización por rol y ficha, tipo de vehículo y movilidad obligatorios, reintentos, cierre y exclusión de repuestos e insumos de la base de comisión. |
| [Ejemplo](test/example.test.mjs) y [recorrido](test/recorrido.test.mjs) | Aislamiento de la práctica, resultados económicos de ambos pedidos con las cuatro alternativas, cobro manual simulado y enlaces internos del recorrido sin conexión. |

## Pruebas adicionales

Para probar el cliente HTTP con puertos locales, usá `$env:AUXILIO_TEST_NETWORK = '1'` y `npm test`. Al terminar, quitá esa variable o dejala vacía. Un error `connect EACCES` indica que esa conexión fue rechazada. Registrá el resultado de red por separado del transporte interno.

La prueba opcional PostgreSQL requiere un servidor local autorizado con PostGIS, el controlador `pg` y una **base exclusiva descartable** llamada `pulso_test_` seguida de letras minúsculas, dígitos o guiones bajos. Verificá el destino antes de definir `PULSO_TEST_DATABASE_URL`. No se toma la URL de operación. Las migraciones sí persisten en esa base, aunque los datos del ensayo se reviertan. Ver [DATABASE.md](DATABASE.md).

## Recorrido manual a repetir en navegador

Los casos de [aislamiento web](test/trial.test.mjs) comparan dos navegadores simulados, prueban rechazo de conexiones a datos operativos, vencimiento y cobertura, y verifican los presupuestos simulados de 24 combinaciones de servicio y vehículo. La [prueba del formulario móvil](test/mobile-web.test.mjs) usa la aplicación y el servidor reales con una pantalla simulada, sin GPS ni red. Antes de usar un teléfono real, revisá que el dominio de ensayo muestre la leyenda de demo y que no pida credenciales ni datos de pago.

1. Iniciá `npm run ejemplo`. Elegí **Ejemplo en auto** y comprobá los precios de $50.000 y $58.000 y las demoras de 25 y 12 minutos.
2. Contratá la de $50.000. Cambiá a Taller Norte y verificá que no pueda abrir el trabajo. Entrá como Auxilio del Cerro, revisá dirección y contacto y avanzá hasta finalizar.
3. Ingresá como administración y comprobá volumen $50.000, comisión $3.500 y saldo $3.500. Ensayá un pago de $1.000 con una referencia de práctica. El saldo debe pasar a $2.500. Repetir la misma referencia debe rechazarse.
4. Reiniciá el ejemplo y elegí Taller Norte. Al cierre se esperan $58.000 de volumen y $4.300 de comisión. No uses comprobantes ni contactos reales.
5. Reiniciá y elegí **Ejemplo en moto**. Compará las ofertas de $34.000 en camioneta y $35.000 en moto. Con Taller Norte, verificá que $12.000 de aceite y $3.000 de filtro se excluyan de la base. Al cerrar, el cargo debe ser de $2.000. La otra propuesta genera un cargo de $1.900 si reiniciás y la elegís.
6. En `npm run demo`, probá el pedido desde cero, GPS denegado y ubicación manual. Verificá la pantalla angosta, la navegación por teclado y sesiones independientes. Cancelá un pedido aceptado y comprobá que el prestador pierda los datos de contacto y conserve solo la lectura del chat.
7. Completá una ficha que ofrezca service y llegue en moto. Confirmá que grúa y remolque quede desmarcado e inhabilitado. Seleccioná solo motos y aprobá la ficha como administración. Verificá que el prestador pueda atender la moto y que no vea el pedido de auto.
8. Abrí [el recorrido HTML](PULSO-Auxilio-Recorrido.html) sin servidor y seguí cada propuesta hasta el saldo. Confirmá que se abra en Moto y que en cada etapa puedas cambiar entre Moto y Auto o volver al inicio.
9. En la aplicación, recorré las doce categorías desde una pantalla angosta. Probá cada una de las siete nuevas con Auto y Moto. Revisá que se vean el título y las sugerencias correspondientes y que el formulario conserve el texto al cambiar de vehículo.
10. Pedí **Compra y entrega de repuestos** para una moto. En una ficha compatible, cotizá $15.000 de filtro, $4.000 de traslado y $2.000 de trabajo. Sin exenciones y con la tasa del 10 %, comprobá un total de $21.000, una base de $6.000 y un cargo de $600 al finalizar. Probá también que una ficha sin esa categoría no vea ni pueda cotizar el pedido.

En una demo pública, usá identidades y direcciones ficticias. Verificá desde dos navegadores independientes que las acciones de uno no afecten la práctica del otro. Registrá por separado los resultados de la demo local y la prueba desde el celular.

La prueba con red intermitente debe verificar tanto la recuperación desde el mismo borrador como el caso de recargar la página, que pierde la clave. Si no hay confirmación, revisá **Mis pedidos** antes de iniciar otro.
