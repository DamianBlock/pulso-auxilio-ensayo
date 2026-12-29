# DaleGo

**Antes de contactar prestadores o coordinar auxilios reales**, revisá los [pendientes legales, fiscales, de seguros y de desarrollo](README-LEGALES.md). La guía incluye las decisiones para la apertura y cómo dejar constancia de cada revisión.

Consultá la [guía para hablar con gomerías y convocar por Facebook](GUIA-GOMERIAS.md), la [preparación de la migración 009](MIGRACION-009.md) y el [ensayo de recuperación](ENSAYO-RECUPERACION.md). El piloto sigue siendo de práctica.

Piloto de asistencia para autos y motos en Tucumán. El prestador elige qué servicios ofrece, qué vehículos atiende y cómo llega. Puede ir en moto a hacerle un service a un auto. Cada presupuesto muestra el medio de llegada, el precio y la demora.

## Mi taller en DaleGo Conductor

Abrí [Mi taller](https://dalego-piloto-tucuman.onrender.com/conductor/#taller) con una cuenta de prestador. Los datos de ejemplo persisten en tu cuenta. Usá nombres inventados y dejá el teléfono en blanco. No hagas despachos ni cobros reales.

1. Tocá **+ Cliente**, elegí el origen y guardá un alias y un vehículo de prueba. No necesita una cuenta de Cliente.
2. Desde la ficha usá **Presupuestar**, separá mano de obra, materiales, traslado y otros, y descargá el PDF. Agendá el trabajo y finalizalo. El historial guarda el detalle sin alterar los pedidos del mercado.
3. En **Caja**, anotá un gasto de combustible. Con un trabajo finalizado por $25.000 y un gasto de $3.000 el día elegido, si no hay otros movimientos, el saldo es $22.000 y la comisión de DaleGo es $0. Es un registro simulado, sin comprobación de cobro ni valor fiscal. Un gasto guardado o trabajo cerrado no se puede editar.
4. En **Avisos**, cargá el próximo mantenimiento. Podés guardar el archivo de calendario e importarlo. Cambios posteriores y avisos cerrados no se sincronizan con ese archivo.
5. En **Mi tarjeta**, guardá un borrador. Con ficha aprobada, zona activa y documentos de prueba vigentes podés publicarla y descargar el QR o compartir el enlace manualmente. Cualquiera con el enlace ve el perfil de prueba. Desde otro celular con sesión de Cliente enviá una consulta ficticia. Volvé a la agenda para verla, archivarla o convertirla en cliente. Retirá la tarjeta y comprobá que el QR deje de abrirla.

La comisión del taller es siempre cero. Para pedidos de DaleGo siguen vigentes las [reglas comerciales](BUSINESS_RULES.md). El ingreso por trabajos propios queda separado de **Ganancias**, que informa los pedidos intermediados.

## Qué podés probar

Para pedir grúa, elegí el origen A con GPS, buscador o mapa, y marcá el destino B. Usá **Calcular por calles** para consultar la ruta estimada, o mantené la distancia directa. En la demo web, **Completar con datos de ejemplo** carga los dos puntos. Revisá el DNI de ejemplo y compará las propuestas por precio, llegada y reputación. En **Perfiles** podés practicar la presentación de documentos del prestador. No cargues datos reales en el ensayo.

En la aplicación web elegí un servicio y tocá los motivos que describen el problema. Se agregan al texto y podés corregirlos. **Ver mapa** lleva al punto de encuentro. Marcá el lugar o tocá **Usar GPS en vivo** y aceptá el permiso del navegador. Verificá la calle sugerida y la altura. Si no se encuentra la calle, podés conservar las coordenadas y escribir una referencia. Usá **Buscar dirección** para actualizar la sugerencia después de mover el pin.

Antes de enviar, **Cancelar solicitud** permite descartar el borrador o seguir editando. Después de enviar, en **Mis pedidos** podés elegir un motivo, editarlo y confirmar **Cancelar pedido** hasta que salga el prestador. Después de la salida usá **Informar un problema** para que administración revise el caso.

Para probar las doce categorías sin servidor, abrí [PULSO-Auxilio-Movil.html](PULSO-Auxilio-Movil.html) con un navegador. Elegí Moto o Auto y tocá cualquier servicio. Podés comparar presupuestos ficticios, simular la contratación y consultar el saldo al finalizar. Es un recorrido precalculado. Para regenerarlo usá `npm run movil`.

En el ensayo web, elegí un servicio y el vehículo, tocá **Completar con datos de ejemplo** y dejá marcada la opción de recibir propuestas simuladas. Revisá el pedido y tocá **Simular pedido**. En Tafí Viejo podés comparar al prestador que llega en moto con el que llega en camioneta. Para remolque se comparan un utilitario equipado y una grúa.

Con **Perfiles** podés seguir la operación como prestador o como administración desde el mismo navegador. Cada navegador tiene una práctica separada, que se borra en una hora o antes si se reinicia el servidor. Usá solo datos ficticios. No hay pagos, suscripciones, comunicaciones externas ni despachos reales.

El catálogo tiene **12 servicios** para autos y motos. Cada prestador recibe los pedidos compatibles con su ficha aprobada y su zona de cobertura.

| Necesidad | Servicios |
| --- | --- |
| Asistencia en el lugar | Gomería móvil, auxilio de batería, cerrajería automotor y combustible de emergencia |
| Revisión o reparación | Mecánica ligera, electricidad automotor y escaneo computarizado |
| Mantenimiento y equipamiento | Service a domicilio, lavado a domicilio e instalación de accesorios |
| Traslados y entregas | Grúa y remolque, compra y entrega de repuestos |

En la demo usá datos ficticios. Para probar una entrega, elegí **Compra y entrega de repuestos**, marcá **Moto** y pedí un filtro para una Honda Wave 110. Al cotizar como prestador, separá el costo del filtro del traslado y del trabajo. Solo los dos últimos conceptos generan comisión en este ejemplo.

## Probalo en Windows

**Para verlo sin instalar nada**, abrí [PULSO-Auxilio-Recorrido.html](PULSO-Auxilio-Recorrido.html) en el navegador. Empieza en **Moto**. Podés pasar a **Auto**, comparar dos propuestas por pedido, simular el cierre y ver la comisión. La guía usa resultados precalculados y no guarda cambios.

**Para usar la aplicación completa**, necesitás Node.js 24.15.0 o compatible. La demo no requiere paquetes adicionales, claves ni acceso a Internet.

1. Extraé el ZIP completo en una carpeta. Abrí [Iniciar-Demo.cmd](Iniciar-Demo.cmd) o ejecutá `npm run ejemplo` en esa carpeta.
2. Dejá la consola abierta e ingresá en [http://127.0.0.1:4310](http://127.0.0.1:4310). Usá la dirección que imprime el servidor. Abrir directamente `public/index.html` omite el servidor y la API.
3. Pulsá **Ejemplo en moto** para ver el service de una Honda Wave 110 o **Ejemplo en auto** para ver la asistencia por una pinchadura de un Fiat Palio 2014. Entrás como Inés en Tafí Viejo.
4. Elegí cómo pagarías y confirmá una oferta. Pulsá **Cambiar de perfil** o **Demo** y seleccioná al prestador que elegiste.
5. En **Pedidos**, abrí el trabajo en curso. Marcá **Iniciar viaje**, **Confirmar llegada**, **Comenzar trabajo** y **Finalizar servicio**. En **Mi cuenta** aparece la comisión.
6. Volvé como Inés a **Mis pedidos** para calificar. Cambiá a **Equipo DaleGo** y abrí **Comisiones** para practicar la conciliación. Una referencia ficticia, por ejemplo `DEMO-01`, permite ensayar un pago parcial o total sin mover dinero.
7. Desde **Mis pedidos** de Inés podés abrir el otro ejemplo. Detené el servidor con Ctrl+C para descartar los datos. Reiniciá para volver a elegir entre los presupuestos.

| Vehículo de Inés | Prestador | Llega en | Demora | Precio | Base | Comisión al 10 % |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Honda Wave 110 | Auxilio del Cerro | Camioneta | 35 min | $34.000 | $19.000 | $1.900 |
| Honda Wave 110 | Taller Norte | Moto | 15 min | $35.000 | $20.000 | $2.000 |
| Fiat Palio 2014 | Auxilio del Cerro | Camioneta | 25 min | $50.000 | $35.000 | $3.500 |
| Fiat Palio 2014 | Taller Norte | Moto | 12 min | $58.000 | $43.000 | $4.300 |

El service incluye cambio de aceite y filtro y revisión de la cadena. Los importes son ficticios, en pesos argentinos. Inés paga directamente al prestador. El cierre registra la comisión sobre traslado y mano de obra, sin incluir materiales ni repuestos. La aplicación no verifica el pago del conductor.

## Otros modos

| Comando | Uso |
| --- | --- |
| `npm run demo` | Empieza sin pedidos. Entrá en **Demo**, elegí a Inés y creá una solicitud. Para probar el service, elegí **Service a domicilio**, marcá **Auto** o **Moto** y completá los datos. Cambiá de perfil para cotizar. |
| `npm run ejemplo` | Inicia la práctica con los dos pedidos y cuatro presupuestos de la tabla. |
| `npm run recorrido` | Regenera la guía HTML desde cuatro ensayos en memoria. Reemplaza el HTML generado en la raíz. |
| `npm run check` | Comprueba sintaxis, configuración, migraciones locales, recursos públicos y documentación. |
| `npm test` | Ejecuta las pruebas con datos descartables. Consultá [TESTING.md](TESTING.md). |
| `npm start` | Modo persistente separado. Lee la configuración local opcional. Revisá primero [DEPLOYMENT.md](DEPLOYMENT.md), especialmente la ubicación de la base y el alta administrativa. |

Para probar varios perfiles al mismo tiempo usá perfiles de navegador independientes. Dos pestañas de un mismo perfil comparten sesión. Si el puerto ya está ocupado, detené la otra demo o usá `$env:PORT='4311'` en una consola de PowerShell y ejecutá `npm run ejemplo`. Abrí el origen exacto que indique esa consola.

## Antes de operar

Los comandos de práctica de Windows abren el servidor en la propia computadora. La demo para celular debe mantenerse aislada de la operación. Consultá [el estado del piloto](PROJECT_STATUS.md) para conocer su disponibilidad. Los pedidos, pagos y cambios de perfil de prueba son simulados. No ingreses información personal ni pidas asistencia real en la demo.

Se usa distancia radial y disponibilidad declarada. El GPS solo sigue el teléfono mientras se completa el formulario y se detiene al revisar, cambiar de pantalla o mover el punto a mano. No hay seguimiento del viaje, despacho automático ni verificación bancaria.

| Necesidad | Referencias |
| --- | --- |
| Retomar el desarrollo | [PROJECT_STATUS.md](PROJECT_STATUS.md), [DECISIONS.md](DECISIONS.md), [AGENTS.md](AGENTS.md) |
| Entender producto y comisiones | [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md), [BUSINESS_RULES.md](BUSINESS_RULES.md) |
| Revisar el código y los datos | [ARCHITECTURE.md](ARCHITECTURE.md), [API.md](API.md), [DATABASE.md](DATABASE.md) |
| Validar la operación | [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [DEPLOYMENT.md](DEPLOYMENT.md) |
| Consultar cambios y pendientes | [CHANGELOG.md](CHANGELOG.md), [ROADMAP.md](ROADMAP.md) |
