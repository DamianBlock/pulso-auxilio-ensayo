// El servidor identifica la edición de los cuatro textos al registrar cada aceptación.
export const statements={
  terms:'Acepto los Términos y Condiciones de DaleGo Piloto.',
  privacy:'Leí la Política de Privacidad y acepto el tratamiento de mis datos personales para participar en el piloto.',
  documentation:'Declaro que la documentación personal y del vehículo es auténtica y está vigente dentro de la simulación.',
  commercial:'Acepto las condiciones comerciales, las tarifas y las comisiones de prueba.',
  service:'Acepto las condiciones de prestación de servicios del piloto.',
  marketing:'Quiero recibir promociones y novedades de DaleGo.'
}

export const documents = {
  terms: {
    title: 'Términos y Condiciones',
    sections: [
      ['Prueba en Tucumán', 'DaleGo Piloto permite ensayar pedidos de auxilio entre participantes registrados. Para crear una cuenta de cliente o conductor verificá tu correo. Si el envío está deshabilitado, el acceso se limita a invitaciones. Antes de ofrecer servicios, los conductores necesitan aprobación. Los viajes, trabajos, precios y pagos son simulados. Ante una emergencia real, buscá asistencia fuera de esta aplicación.'],
      ['Tu cuenta', 'Usá un nombre y un celular ficticios, documentos de ejemplo y lugares públicos. No incluyas datos de terceros. Mantené en privado tu contraseña, tu invitación y tu código de recuperación.'],
      ['Cómo probar un pedido', 'Como cliente, indicá el vehículo, el problema y el punto de encuentro. Para grúa, agregá el destino. Podés comparar las propuestas disponibles y elegir una. La aceptación registra un acuerdo de prueba.'],
      ['Cancelaciones e incidentes', 'Como cliente, podés cancelar mientras el pedido esté abierto o contratado. Desde que el conductor inicia el viaje, informá el problema a administración para que lo revise. Evitá datos personales en el motivo y en el chat.'],
      ['Tu decisión', 'Para activar o seguir usando la cuenta necesitás confirmar los textos obligatorios de tu perfil. Si no estás de acuerdo, podés salir. La opción de recibir novedades es independiente.']
    ]
  },
  privacy: {
    title: 'Política de Privacidad y Protección de Datos Personales',
    sections: [
      ['Cuenta y acceso', 'Para identificar tu cuenta y proteger el acceso guardamos el perfil, el nombre y el celular de prueba, junto con verificadores de contraseña y recuperación. Usamos cookies de sesión. Cuando pedís un código para registrarte, vincular tu correo o recuperar la contraseña, Brevo recibe tu dirección y el mensaje con el código para hacer el envío. Usá una casilla propia. DaleGo guarda una huella del correo y no conserva la dirección en texto claro.'],
      ['Documentos de ejemplo', 'Para el cliente se guarda una huella digital del número de DNI ficticio. Si está habilitada la verificación de correo, se usa el correo verificado de tu cuenta. Ambas cuentas simulan la verificación del celular, el frente y dorso del DNI y una selfie. El conductor agrega ejemplos de licencia, cédula, vehículo, patente, seguro, constancia de CUIT, antecedentes y habilitaciones de servicio. Gestión revisa las presentaciones y registra decisiones y vigencias simuladas. La aplicación no pide fotos ni consulta registros oficiales en el piloto. No incluyas datos personales en los motivos de rechazo.'],
      ['Pedidos y comunicaciones', 'Para ensayar la coordinación guardamos vehículo, descripción, ubicación, destino si corresponde, ofertas, acuerdos, movimientos simulados, mensajes, cambios de estado, incidentes y calificaciones. Administración puede revisar pedidos, conversaciones e incidentes.'],
      ['Quién ve el pedido', 'Los prestadores compatibles ven la zona, la distancia aproximada y el detalle para cotizar. El cliente ve propuestas y calificaciones. Al elegir, ambas partes acceden a los contactos de prueba y a los puntos del pedido. Si se cancela, se retira ese acceso compartido.'],
      ['GPS opcional', 'Podés marcar un lugar público en el mapa. Si activás el GPS, el navegador usa tu ubicación real y puede actualizarla hasta que lo detengas o pases a revisar el pedido. Revisá el punto antes de enviarlo. Se guarda la ubicación enviada, sin registrar tu recorrido.'],
      ['Mapas y rutas', 'OpenStreetMap recibe la zona visible. Para sugerir calles, Photon recibe tu búsqueda o coordenadas aproximadas, incluso al usar GPS. Si calculás la ruta de grúa, OSRM recibe ambos puntos redondeados. Estos servicios pueden ver tu dirección IP.'],
      ['Consultas de precios', 'Para medir el uso registramos aperturas, estimaciones y clics en el aviso, con fecha, servicio, vehículo, kilómetros e importes según corresponda. Solo administración ve el informe de los últimos 30 días, por cuenta o identificador temporal de visita. Se depuran los eventos anteriores.'],
      ['Aceptaciones y novedades', 'Guardamos el identificador de tu cuenta, la versión de los textos, la fecha y hora, tus declaraciones y tus elecciones. Podés cambiar o retirar la autorización para promociones en la aplicación. El piloto solo registra tu preferencia y no envía publicidad.'],
      ['Dónde quedan los datos', 'La aplicación funciona en Render y guarda los registros en una base persistente de Neon. Puede haber procesamiento fuera de Argentina. Cerrar sesión no borra tu historial. El plazo general de conservación del piloto está pendiente de definición.'],
      ['Tus derechos en Argentina', 'Podés pedir acceso, actualización, rectificación o supresión de tus datos cuando corresponda. Contactá a administración por el canal donde te sumaste al piloto. Ante un incumplimiento de la Ley 25.326, podés reclamar ante la Agencia de Acceso a la Información Pública (AAIP).']
    ]
  },
  commercial: {
    title: 'Condiciones comerciales y comisiones de prueba',
    sections: [
      ['Importes simulados', 'Revisá el alta, la mensualidad y la comisión que figuran junto a la aceptación. Los importes se expresan en pesos argentinos. Esta prueba no genera deudas, débitos ni transferencias reales.'],
      ['Cálculo de la comisión', 'La tasa se aplica a desplazamiento, mano de obra y otros servicios. Quedan fuera materiales, repuestos y otros conceptos. El resultado se redondea al centavo más próximo, con medio centavo hacia arriba.'],
      ['Cuándo se registra', 'Administración puede modificar las tarifas. Cada pedido conserva las condiciones vigentes al aceptar el presupuesto. La comisión simulada se registra al finalizar el trabajo. Un pedido cancelado no genera ese cargo.'],
      ['Exenciones', 'La comisión puede quedar en cero si está desactivada, hay una promoción vigente o el pedido se inició por el canal de cliente propio con acreditación aprobada y vigente.']
    ]
  },
  service: {
    title: 'Condiciones de prestación del servicio',
    sections: [
      ['Tu ficha de conductor', 'Para la simulación, declará datos coherentes con los documentos ficticios y sus vigencias. Indicá zona, disponibilidad, servicios, vehículos que atendés y medio de traslado. La aprobación del piloto no acredita habilitación profesional.'],
      ['Cobertura y equipo', 'Ofrecé únicamente servicios compatibles con tu ficha. Podés ir en moto a hacer service a domicilio. La moto queda excluida para grúa y remolque. Cambiar el medio de traslado requiere presentar otra vez la documentación de ejemplo y obtener aprobación.'],
      ['Presupuesto y seguimiento', 'Detallá los conceptos, importes y tiempo estimado. Si te eligen, simulá el viaje, la llegada, el trabajo y el cierre desde la aplicación. No te desplaces, no cobres ni uses la información del pedido fuera de la prueba.'],
      ['Si surge un inconveniente', 'Informalo en el pedido para que administración lo revise. Usá el chat solo para coordinar la prueba y respetá la privacidad de los demás participantes.']
    ]
  }
}
