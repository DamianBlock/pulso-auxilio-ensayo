# DaleGo Piloto | Ensayo de recuperación y continuidad

Usar cuentas ficticias en un entorno aislado. Mantener separados la demo, el piloto publicado y estas pruebas. Excluir las fichas comerciales reales, el correo saliente, los cobros y cualquier despacho físico. Registrar en [PROJECT_STATUS.md](PROJECT_STATUS.md) fecha, versión, responsable, resultado y pendientes, sin credenciales ni datos personales.

## Copia local con SQLite

Desde la carpeta del proyecto, con Node.js 24.15 o compatible, ejecutar `node --test test/restauracion-piloto.test.mjs`.

[La prueba](test/restauracion-piloto.test.mjs) crea datos ficticios en memoria y genera una copia consistente. Después cambia una preferencia en el origen y recupera la copia en un archivo temporal separado. Al terminar elimina sus archivos de ensayo.

**Criterio de éxito.** Integridad y claves foráneas correctas. Se conservan las versiones de esquema, tarifas, pedidos, presupuestos, contratos, movimientos, dos ediciones de aceptación y el historial de novedades hasta el instante de la copia. El saldo de prueba queda en $2.500 tras un cargo de $3.500 y un pago de $1.000. Se rechazan tanto la referencia de pago duplicada como la modificación de registros inmutables.

## PostgreSQL y PostGIS · pendiente de ensayo aislado

1. Preparar dos bases de prueba independientes y vacías, origen y destino, con identificación visible del entorno. Verificar que ninguna conexión apunte a la operación. Acordar cuánto tiempo se tolera sin servicio y qué antigüedad máxima puede tener la copia.
2. En el origen, aplicar las migraciones y generar datos ficticios equivalentes a la prueba local. Registrar hora UTC del corte, versión del esquema, identificadores de prueba, saldo y estado de cada aceptación. Detener escrituras durante la medición y la copia.
3. Generar una copia mediante la herramienta de respaldo elegida. Mantenerla cifrada fuera del repositorio. Reanudar el origen y cambiar una preferencia como marca posterior al corte. Recuperar únicamente en el destino con acceso restringido. Medir el tiempo hasta que la aplicación quede utilizable.
4. Comparar con el corte las filas, importes, textos y versiones. Verificar permisos del rol de aplicación, claves foráneas, inmutabilidad, consulta de prestadores por distancia y rechazo de un pago repetido. La marca posterior debe quedar fuera de la copia.
5. Antes de considerar una recuperación operativa, ensayar la invalidación de sesiones y códigos previos y la conciliación de operaciones y bajas de contacto posteriores al corte. Mantener desactivadas las comunicaciones hasta reconciliar las exclusiones. Registrar diferencias, tiempo medido y antigüedad de la copia. Marcar pendiente si falta una prueba o se excede un límite acordado.

## Dos celulares y una PC · pendiente de ensayo físico

Usar Cliente en el celular A, Conductor en el B y Gestión en la PC. Elegir una ubicación pública de ejemplo, un prestador aprobado y una comisión de prueba activa sin exenciones.

| Caso | Acción | Resultado esperado |
| --- | --- | --- |
| 1. Pedido y privacidad | A solicita gomería. B oferta. A acepta y luego cancela antes de la salida. Actualizar B. | Antes del acuerdo B ve solo la zona y la distancia aproximada. Tras aceptar ve el punto. Al cancelar pierde el acceso compartido y no se genera cargo. |
| 2. Interrupción y cierre | Crear otro pedido. A corta la red al confirmar, reconecta y consulta el mismo pedido antes de reintentar. B completa las etapas y corta la red al finalizar. Volver a consultar. | No se anuncia éxito sin confirmación. Si el paso quedó pendiente, repetirlo sobre el mismo pedido. Al terminar hay un contrato y un cargo. El saldo coincide en B y Gestión. |
| 3. Incidente y suspensión | En un tercer pedido, B inicia el viaje. A informa un problema ficticio. Gestión suspende al prestador, revisa la incidencia y cancela el caso. B actualiza y vuelve a intentar por el enlace guardado. | Gestión conserva el historial y puede intervenir. B deja de ver el detalle y no puede avanzar. El pedido cancelado no suma deuda y el cargo anterior se conserva. |
| 4. Salida | Cerrar sesión en cada dispositivo. Usar Atrás y volver a abrir enlaces privados. | Se exige iniciar sesión otra vez. El historial, la agenda y las coordenadas no deben quedar visibles a otra persona. |

Si hay filtraciones, duplicados o diferencias de saldo, registrar el paso exacto, suspender la apertura de ese flujo y repetir la prueba luego de corregirlo. Consultar [seguridad](SECURITY.md) y [pendientes por responsable](README-LEGALES.md).
