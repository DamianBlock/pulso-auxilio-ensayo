# Cambios de DaleGo

## 1.0.0-pilot.4 · 22 de diciembre de 2026

- El catálogo crece de cinco a doce servicios para autos y motos. Se incorporan cerrajería automotor, combustible de emergencia, compra y entrega de repuestos, electricidad automotor, escaneo computarizado, lavado a domicilio e instalación de accesorios.
- Al solicitar las nuevas categorías se requiere identificar el tipo de vehículo. Para ofrecerlas, la ficha debe incluir el medio de llegada. Se mantienen la aprobación de especialidades y el cálculo de comisiones por concepto.
- La [guía de inicio](README.md) incluye una práctica de compra y entrega de repuestos. La [referencia de la API](API.md#catálogo-de-servicios) distingue la categoría de entrega del importe de las piezas presupuestadas.

## 1.0.0-pilot.3 · 22 de diciembre de 2026

- El conductor puede pedir auxilio o service a domicilio para auto o moto. Cada prestador declara los vehículos que atiende y cómo llega al lugar. Un técnico que se traslada en moto puede atender ambos tipos y queda excluido de grúa y remolque.
- Los presupuestos muestran la movilidad declarada y la conservan al cambiar la ficha. Una propuesta incompatible queda visible sin opción de contratar. Los cambios de servicios, vehículos o movilidad requieren una nueva aprobación.
- La práctica y el recorrido sin conexión incluyen el service de una Honda Wave 110 y la pinchadura de un Fiat Palio 2014. Cada pedido ofrece una alternativa en moto y otra en camioneta.
- La migración 003 amplía los esquemas de SQLite y PostgreSQL. El tipo del vehículo forma parte de la clave de comparación de los reintentos. Se mantienen las reglas de comisión y las condiciones de los contratos anteriores.

## 1.0.0-pilot.2 · 22 de diciembre de 2026

- Se incorporaron el inicio de Windows y un ejemplo opcional con un pedido en Tafí Viejo, dos ofertas comparables y orientación para pasar de un perfil a otro. El recorrido HTML autónomo se genera con dos circuitos de prueba en memoria.
- La creación de pedidos admite una clave de reintento por conductor. El navegador mantiene la clave mientras reintenta el mismo borrador.
- La migración 002 agrega `job_requests` y `settings_history` para SQLite y PostgreSQL. Se conservan la configuración de partida y los cambios siguientes. La interfaz controla ediciones simultáneas y el prestador puede ver las condiciones de su alta.
- Se corrigieron el cálculo mostrado al cancelar, el acceso de lectura al chat cancelado, el retiro de detalles al perder permisos y el tratamiento de respuestas GPS tardías. Las fechas de promociones se validan en UTC.
- Se completó el control de integridad del proyecto y la documentación de operación y continuidad. Se agregaron pruebas de migración, reintentos, condiciones, interfaz y ambas ramas del ejemplo.
- Las verificaciones ejecutadas y las pendientes se mantienen en [PROJECT_STATUS.md](PROJECT_STATUS.md).

## 1.0.0-pilot.1 · Base local encontrada el 20 de diciembre de 2026

El proyecto ya contenía la interfaz, el servidor Node.js, las tres vistas por rol, el esquema 001, el adaptador SQLite y el de PostgreSQL/PostGIS. Incluía solicitud, cotización, aceptación, geolocalización radial, estados, chat, reputación, incidencias, reglas comerciales, contratos, asientos y conciliación. La primera ejecución de la suite local en esta continuación aprobó 29 casos. Faltaban el archivo de `npm run check` y varios documentos de continuidad.
