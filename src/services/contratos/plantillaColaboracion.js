/**
 * Plantilla del CONTRATO DE COLABORACIÓN EMPRESARIAL.
 * Es el texto del contrato firmado con BTG (Grupo BTG S.A.S. – M&M Metals Gold S.A.S.), pasado a plantilla: lo único que cambia
 * entre un cliente y otro son los datos del cliente (nombre, documento, domicilio, representante, notificaciones y fecha).
 * Los datos de M&M salen de config/empresa.js.
 *
 * La plantilla devuelve una lista de bloques que luego se dibujan en Word (renderDocx) y en PDF (renderPdf):
 *   { t: 'titulo' | 'sub' | 'p', x }          título, subtítulo y párrafo
 *   { t: 'li', x, marca, nivel }              ítem: marca null = viñeta; si no, el número o letra ("1.", "a)")
 *   { t: 'firma', lineas: [x, ...] }          bloque de firma
 *   { t: 'anexo' }                            página del anexo (solo en Word: la completa quien lo lleva a la notaría)
 * En los textos, **así** es negrilla y __así__ es cursiva.
 *
 * IMPORTANTE: si cambia el texto del contrato, sube VERSION (queda guardada en cada contrato generado).
 */
const { partesDeFecha, conMiles } = require('./letras');

const VERSION = '1.0';

const ALIAS_POR_DEFECTO = 'EL CLIENTE';

const ETIQUETA_DOCUMENTO = {
  NIT: 'Nit. No.',
  CC: 'cédula de ciudadanía No.',
  CE: 'cédula de extranjería No.',
  TI: 'tarjeta de identidad No.',
  PASAPORTE: 'pasaporte No.',
  PEP: 'PEP No.',
  PPT: 'PPT No.',
  EXTRANJERO: 'documento de identificación No.',
};

const SUFIJOS_LEGALES = /\b(S\.?\s?A\.?\s?S\.?|S\.?\s?A\.?|LTDA\.?|LIMITADA|S\.?\s?EN\s?C\.?|E\.?\s?U\.?)\s*$/i;
const PALABRAS_GENERICAS = /^(GRUPO|SOCIEDAD|EMPRESA|COMPAÑÍA|COMPANIA|CIA\.?|CORPORACI[OÓ]N|FUNDACI[OÓ]N|ASOCIACI[OÓ]N)\s+/i;

/** Nombre sin la forma legal: "Grupo BTG S.A.S." -> "GRUPO BTG". */
const nombreSinSufijo = (nombre) => String(nombre || '').trim().replace(SUFIJOS_LEGALES, '').trim().toUpperCase();

/**
 * Cómo se llamará el cliente dentro del contrato si no se escribe otra cosa: "Grupo BTG S.A.S." -> "BTG".
 * Personas naturales (o si no queda nada) -> "EL CLIENTE".
 */
function aliasSugerido(nombre, tipoCliente = 'JURIDICA') {
  if (tipoCliente === 'NATURAL') return ALIAS_POR_DEFECTO;
  const corto = nombreSinSufijo(nombre).replace(PALABRAS_GENERICAS, '').trim();
  return corto.length >= 2 && corto.length <= 40 ? corto : ALIAS_POR_DEFECTO;
}

/** Encabezado y pie de cada página, como el papel membretado del contrato de ejemplo (nombre del cliente y sus datos de contacto). */
function membrete({ cliente: c }) {
  const nit = c.tipo_documento === 'NIT' ? `NIT: ${conMiles(c.numero_documento)}` : `${c.tipo_documento}: ${conMiles(c.numero_documento)}`;
  const tel = /^3\d{9}$/.test(String(c.telefono || '')) ? `(+57) ${c.telefono}` : c.telefono;
  return { encabezado: nombreSinSufijo(c.nombre), pie: [nit, c.correo, tel].filter(Boolean).join(' / ') };
}

/** El documento del cliente como se escribe en el contrato: "Nit. No. 901.828.719-1" */
const documentoDe = (c) => `${ETIQUETA_DOCUMENTO[c.tipo_documento] || 'Documento No.'} ${conMiles(c.numero_documento)}`;

/** Bloques de las dos partes (encabezado del contrato). */
function bloquesDePartes({ cliente: c, empresa: e, A }) {
  const juridica = c.tipo_cliente === 'JURIDICA';
  const bloques = [
    { t: 'p', x: 'Entre los suscritos a saber:' },
    { t: 'p', x: `**${c.nombre.toUpperCase()}**`, junto: true },
    { t: 'p', x: `${documentoDe(c)}.`, junto: true },
    { t: 'p', x: `Domicilio: ${c.ciudad}.`, junto: true },
  ];
  if (juridica) {
    bloques.push({
      t: 'p',
      x: `Representante legal: ${c.representante_nombre.toUpperCase()}, mayor de edad, identificado(a) con la cédula de ciudadanía No. ${conMiles(c.representante_documento)}.`,
    });
  } else {
    bloques.push({ t: 'p', x: 'Mayor de edad, quien actúa en nombre propio.' });
  }
  bloques.push(
    { t: 'p', x: `Para efectos del presente contrato se denominará ${A}.` },
    { t: 'p', x: `**${e.nombre}**`, junto: true },
    { t: 'p', x: `Nit. No. ${e.nit}.`, junto: true },
    { t: 'p', x: `Domicilio: ${e.domicilio}.`, junto: true },
    {
      t: 'p',
      x: `Representante legal: ${e.representante_nombre}, mayor de edad, ${e.representante_identificada} con la cédula de ciudadanía No. ${conMiles(e.representante_documento)}.`,
    },
    { t: 'p', x: 'Para efectos del presente contrato se denominará **LA CONTRAPARTE**.' },
  );
  return bloques;
}

/** Bloques de la parte de los datos de notificación (cláusula vigésima tercera). */
const bloquesDeNotificacion = (nombre, correo, direccion, celular) => [
  { t: 'p', x: `**${nombre}**`, junto: true },
  { t: 'p', x: `**Correo electrónico:** ${correo}`, junto: true },
  { t: 'p', x: `**Dirección:** ${direccion}`, junto: true },
  { t: 'p', x: `**Celular:** ${celular}` },
];

/**
 * datos = { cliente, empresa, alias, fecha }
 *   cliente: { nombre, tipo_cliente, tipo_documento, numero_documento, ciudad, direccion, telefono, correo, representante_nombre, representante_documento }
 *   alias:   cómo se llama el cliente dentro del contrato ("EL CLIENTE", "BTG"...)
 *   fecha:   "YYYY-MM-DD"
 */
function construirContrato({ cliente: c, empresa: e, alias = ALIAS_POR_DEFECTO, fecha }) {
  const A = `**${alias}**`;
  const CP = '**LA CONTRAPARTE**';
  const P = '**Las Partes**';
  const f = partesDeFecha(fecha);
  const juridica = c.tipo_cliente === 'JURIDICA';

  const b = [];
  const p = (x, extra = {}) => b.push({ t: 'p', x, ...extra });
  const vineta = (x, nivel = 0) => b.push({ t: 'li', x, marca: null, nivel });
  const num = (n, x) => b.push({ t: 'li', x, marca: `${n}.`, nivel: 0 });
  const letra = (l, x) => b.push({ t: 'li', x, marca: `${l})`, nivel: 0 });

  b.push({ t: 'titulo', x: 'CONTRATO DE COLABORACIÓN EMPRESARIAL' });
  b.push({ t: 'sub', x: `${c.nombre} y ${e.nombre}` });
  b.push(...bloquesDePartes({ cliente: c, empresa: e, A }));

  p(`${A} y ${CP}, en conjunto denominadas ${P}, han convenido celebrar el presente **CONTRATO DE COLABORACIÓN EMPRESARIAL**, el cual se regirá por las siguientes cláusulas:`);

  // PRIMERA
  p('**PRIMERA. Naturaleza y Objeto del Contrato.** El presente es un **Contrato De Colaboración Empresarial**, celebrado en virtud de la autonomía de la voluntad privada consagrada en los artículos 1602 del Código Civil y 822 del Código de Comercio.');
  p(`Su objeto consiste en establecer los términos, condiciones y responsabilidades bajo los cuales ${P} colaborarán de manera conjunta, coordinada y complementaria, para la ejecución de actividades de acopio, logística, transporte, comercialización y exportación de materiales, metales preciosos, polimetálicos y minerales, sin que exista entre ellas relación de compraventa, mandato, intermediación, sociedad o subordinación.`);
  p('En desarrollo de esta colaboración:', { junto: true });
  vineta(`**${c.nombre.toUpperCase()}** — ${A} asumirá las labores de recolección, transporte, logística, acopio, comercialización y exportación, así como la gestión de trámites aduaneros, cambiarios y financieros, incluyendo la posibilidad de otorgar anticipos operativos a ${CP}.`);
  vineta(`${CP} se encargará de suministrar los materiales o productos objeto de la colaboración, garantizando en todo momento su origen lícito, trazabilidad, documentación y cumplimiento de la normativa minera, ambiental, aduanera y comercial aplicable.`);
  p(`${P} manifiestan que este acuerdo tiene fines de colaboración económica y operativa, conservando cada una su independencia jurídica, técnica, contable y patrimonial.`);

  // SEGUNDA
  p(`**SEGUNDA. Exclusión de Relaciones Jurídicas Distintas.** ${P} declaran que en virtud del presente contrato solamente se establecerá una relación comercial. Por lo tanto, expresamente declaran con la suscripción del presente contrato que este no constituye ni implica: a) una sociedad de hecho o de derecho, unión temporal o consorcio; b) una relación de compraventa, mandato, agencia o intermediación; c) vínculo laboral alguno entre las partes o con el personal vinculado por cualquiera de ellas.`);
  p('Cada parte actuará de manera autónoma, bajo su propio riesgo y responsabilidad, y responderá por las obligaciones laborales, fiscales, contractuales o de cualquier otra índole que se deriven de su gestión.');

  // TERCERA
  p(`**TERCERA. Exclusión de Relación Laboral.** Entre ${P} no existe relación laboral alguna, ni vínculo de subordinación o dependencia. En consecuencia, cada una actuará con plena autonomía técnica, directiva, administrativa y financiera, por su propia cuenta y riesgo, sin estar sujeto a horarios, subordinación ni instrucciones permanentes por parte de la otra, más allá de las directrices generales necesarias para la correcta ejecución del objeto contractual.`);
  p(`**Parágrafo.** Tampoco existirá relación laboral alguna entre **una parte** y el personal que **la otra** eventualmente emplee o vincule para la ejecución del presente contrato. ${P} declaran que su personal estará bajo su total responsabilidad y subordinación, y en ningún caso podrá entenderse que existe vínculo directo alguno con la contraparte contractual, en ese sentido, ${P} expresamente manifiestan que el presente contrato no genera derechos laborales, prestacionales, indemnizatorios, ni de seguridad social, como tampoco el pago de salarios, horas extras, recargos nocturnos, dominicales o festivos, auxilios, dotaciones, vacaciones, cesantías, intereses a las cesantías, primas legales o extralegales, aportes al sistema de seguridad social integral, o cualquier otra prestación derivada de una relación laboral. Así mismo, cada parte se compromete a asumir la totalidad de las obligaciones relacionadas con el pago de seguridad social de todo el personal que destine para la ejecución del presente contrato y a cumplir con las normas sobre salud ocupacional establecidas para este tipo de actividades.`);

  // CUARTA
  p(`**CUARTA. Aportes de las partes.** Para la celebración y ejecución del presente contrato, ${P} se obligan a hacer, cada una, los siguientes aportes:`);
  num(1, `Aportes de ${A}:`);
  vineta('Infraestructura física, logística de almacenamiento y transporte.', 1);
  vineta('Experiencia administrativa y técnica necesaria para el acopio, transporte, comercialización y exportación de los materiales.', 1);
  vineta('Conocimiento y experiencia en comercio nacional e internacional, cumplimiento regulatorio y gestión aduanera y cambiaria.', 1);
  vineta('Estructura financiera para realizar anticipos operativos o aportes de caja que permitan la ejecución de las operaciones conjuntas.', 1);
  vineta('Personal y recursos tecnológicos para el control, verificación y seguimiento de las actividades de colaboración.', 1);
  vineta('Recursos económicos y financieros que sean requeridos para la ejecución del presente contrato.', 1);
  num(2, `Aportes de ${CP}:`);
  vineta('Disponibilidad, custodia y suministro de los materiales o productos objeto de la colaboración, bien sean metales preciosos y polimetálicos contenidos en arenas y concentrados.', 1);
  vineta(`Entrega de la documentación exigida por ${A} y por la normativa vigente, tales como, pero sin limitarse a: licencias, certificados de origen, RUCOM, guías de transporte, comprobantes de explotación lícita, entre otros.`, 1);
  vineta('Cumplimiento de las exigencias técnicas, ambientales y legales relacionadas con los productos.', 1);
  vineta('Garantía de trazabilidad, transparencia y cumplimiento normativo durante toda la cadena de valor.', 1);

  // QUINTA
  p('**QUINTA. Duración del contrato.** El presente contrato tendrá una duración indefinida, contada desde la fecha de su firma.');
  p(`Cualquiera de ${P} podrá darlo por terminado con una notificación escrita con antelación mínima de treinta (30) días calendario, siempre que no existan operaciones pendientes de liquidar.`);
  p('En todo caso, la terminación requerirá el cierre contable y liquidación final de las actividades en curso.');
  p(`**Parágrafo.** Una vez se haya efectuado el cierre contable y la liquidación final de las actividades en curso, así como el cubrimiento de todas las prestaciones mutuas derivadas del presente contrato, ${P} suscribirán un documento de paz y salvo que refleje la conformidad plena respecto a sus obligaciones. Para la formalización de dicho documento, se concede un término máximo de un (1) mes contado a partir de la fecha en que se termine el contrato.`);

  // SEXTA
  p('**SEXTA. Causales de Terminación.** Además de las causales generales de terminación de los contratos, el presente contrato terminará por cualquiera de los siguientes eventos:', { junto: true });
  vineta(`Por el mutuo acuerdo de ${P}.`);
  vineta(`Por el incumplimiento de las obligaciones y deberes previstos en el presente Contrato por parte de cualquiera de ${P}, sin que se hayan subsanado en los términos de la cláusula de solución de conflictos (vigésima segunda).`);
  vineta('Cuando una Parte, durante la vigencia de este Contrato: (a) Haya estado o se encuentren incluidos en alguna de las listas que administra la Oficina de Control de Activos del Departamento del Tesoro de los Estados Unidos de América ("OFAC"); (b) Sean sindicados, o condenados por narcotráfico y/o lavado de activos; o (c) Se evidencie que sus bienes y negocios provienen de actividades ilícitas.');
  vineta('Comprobación de falsedad o irregularidad en la documentación aportada.');
  vineta(`Por violación del acuerdo de confidencialidad celebrado por ${P} para el desarrollo de este contrato.`);
  vineta('Pérdida de licencias o registros requeridos para ejercer las actividades que le corresponden para la ejecución de este contrato.');
  vineta('Por Fuerza mayor o caso fortuito comprobado.');

  // SÉPTIMA
  p(`**SÉPTIMA. Obligaciones de LA CONTRAPARTE.** ${CP} se obliga especialmente a:`, { junto: true });
  num(1, 'Garantizar el origen lícito y la trazabilidad documental y física de los productos o materiales.');
  num(2, 'Cumplir con la normativa nacional e internacional aplicable en materia de minería, medio ambiente, comercio exterior y prevención de lavado de activos.');
  num(3, `Entregar oportunamente la información y documentación exigida por ${A} para el cumplimiento de las operaciones.`);
  num(4, `Abstenerse de realizar actos que comprometan o puedan comprometer a ${A} ante autoridades o terceros.`);
  num(5, 'Cumplir con las obligaciones contables y tributarias que le correspondan.');
  num(6, 'Informar de manera inmediata cualquier circunstancia que pueda afectar la ejecución del contrato o la legalidad de las operaciones.');
  num(7, 'Colaborar en la verificación técnica y en la liquidación de los resultados de las operaciones conjuntas.');

  // OCTAVA
  p(`**OCTAVA. Obligaciones de ${alias}.** ${A} se obliga especialmente a:`, { junto: true });
  num(1, 'Ejecutar las actividades logísticas, administrativas y comerciales con la debida diligencia profesional.');
  num(2, 'Gestionar los procesos de exportación, facturación nacional e internacional, trámites aduaneros y reintegros de divisas conforme a la ley.');
  num(3, `Entregar los informes y liquidaciones de rendimientos o utilidades a ${CP}.`);
  num(4, 'Cumplir las obligaciones fiscales, cambiarias y contables derivadas de las operaciones bajo su cargo.');
  num(5, 'Efectuar los anticipos y pagos conforme a las liquidaciones verificadas y al __Anexo de Métodos y Criterios de Liquidación y Reparto de Utilidades__.');
  num(6, 'Mantener la confidencialidad y seguridad de la información recibida.');
  num(7, 'Informar oportunamente sobre riesgos, variaciones del mercado o contingencias operativas.');

  // NOVENA
  p('**NOVENA. Mecanismo de Operación y Liquidación.** Las operaciones realizadas bajo este contrato se regirán por los parámetros siguientes:', { junto: true });
  num(1, `${A} recibirá de ${CP} los productos objeto de la colaboración, emitiendo el recibo de depósito o acta de entrega correspondiente.`);
  num(2, `${A} gestionará la comercialización nacional o internacional, previa validación de las condiciones de mercado, de trazabilidad y cumplimiento. El precio y condiciones de negociación de los productos o mercancías serán de autonomía plena de ${A}.`);
  num(3, 'Los resultados económicos de cada operación serán liquidados de forma detallada, indicando los ingresos, costos, gastos, tributos y la proporción de reparto.');
  num(4, 'Los rendimientos netos serán distribuidos conforme al __Anexo de Métodos y Criterios de Liquidación y Reparto de Utilidades__, que forma parte integral del presente contrato.');
  num(5, `Los anticipos realizados por ${A} se imputarán a la participación de ${CP} en las utilidades respectivas.`);
  num(6, `${A} podrá realizar avances de dineros conforme a los recursos que el cliente Nacional o del Exterior realice con relación al objeto del presente contrato.`);

  // DÉCIMA
  p(`**DÉCIMA. Prevención SAGRILAFT:** ${P} manifiestan que los recursos que componen su patrimonio, los que incorpora para el desarrollo del presente contrato no provienen de lavado de activos, financiación del terrorismo, narcotráfico, captación ilegal de dineros y en general de cualquier actividad ilícita. ${P} se obligan a realizar todas las actividades encaminadas a asegurar que todos sus socios, administradores, clientes, proveedores, empleados, etc., y los recursos de estos, no se encuentren relacionados o provengan, de actividades ilícitas. En todo caso, si durante el plazo de vigencia del presente contrato ${CP}, algunos de sus administradores, socios o administradores llegaren a: 1. Ser vinculados por autoridad competente a cualquier tipo de investigación por delitos de narcotráfico, terrorismo, secuestro, lavado de activos, financiación del terrorismo y administración de recursos relacionados con actividades terroristas y otros delitos relacionados con el lavado de activos y financiación del terrorismo. 2. Ser Incluidos en listas para el control de lavado de activos y financiación del terrorismo administradas por cualquier autoridad nacional o extranjera. 3. Ser condenados por parte de las autoridades competentes en cualquier tipo de proceso judicial relacionado con la comisión de los anteriores delitos. 4. Ser señalados públicamente por cualquier medio de amplia difusión nacional (Prensa, Radio, televisión, etc.) como investigados por delitos de narcotráfico, terrorismo, secuestro, lavado de activos, financiación del terrorismo y administración de recursos relacionados con actividades terroristas u otros delitos relacionados con el lavado de activos y financiación del terrorismo y/o cualquier delito colateral o subyacente a estos. **${c.nombre.toUpperCase()}**, tiene el derecho de terminar unilateralmente el CONTRATO sin que por este hecho esté obligado a indemnizar ningún tipo de perjuicio a ${CP}. ${CP} se obliga expresamente a entregar al ${A} la información veraz y verificable que éste le exija para el cumplimiento de la normatividad relacionada con prevención de lavado de activos y financiación del terrorismo y a actualizar sus datos por lo menos anualmente.`);
  p(`**Parágrafo primero.** ${P} declaran y reconocen que: 1. Sus conductas se ajustan a la ley y a la ética, y cumplen con la normatividad aplicable; 2. Que la información y documentación que se suministra es veraz y que cumple con los parámetros normativos aplicables; 3. La totalidad de sus recursos y patrimonio, bienes, ingresos, u otros provienen de actividades lícitas; que ni ellas, ni los subcontratistas utilizados para el desarrollo del objeto contractual, cuando a ello hubiere lugar, se encuentran vinculados directa o indirectamente con actividades de LA/FT/CO, delitos conexos o en general cualquier otra actividad delictiva; 4. Que se aplican estrictos estándares para la prevención y gestión de riesgos LA/FT/CO, delitos conexos o en general cualquier otra actividad delictiva; 5. Autorizan la consulta, verificación y monitoreo de información pertinente para la prevención de riesgos relacionados con lavado de activos, financiación del terrorismo y financiación de la proliferación de armas de destrucción masiva (LA/FT/FPADM); 6. Se comprometen a cumplir todas las disposiciones en materia de prevención de lavado de activos, financiación del terrorismo y financiación de la proliferación de armas de destrucción masiva (LA/FT/FPADM), así como los estándares SAGRILAFT, SARLAFT, KYC y ALA/CFT aplicables; 7. La Parte que incumpla lo establecido en la presente cláusula, bien como persona jurídica o personas naturales vinculadas a esta, responderá ante la otra parte o algún tercero afectado por los perjuicios causados y acepta desde ya como causal de terminación del contrato o vínculo existente el hallazgo positivo de registros u otros alineados con sus políticas internas; 8. Que sus Representantes Legales ni sus socios poseen antecedentes penales, ni disciplinarios, ni fiscales o administrativos, ni se encuentran incursos en algún delito.`);
  p('**Parágrafo segundo.** La infracción comprobada de esta cláusula facultará a la otra parte para dar por terminado de manera inmediata el contrato, sin indemnización alguna y con derecho a exigir los perjuicios derivados.');

  // DÉCIMA PRIMERA
  p(`**DÉCIMA PRIMERA. Autorización, Reporte Y Consulta A Centrales De Riesgo. - Autorización Expresa Para Reportar, Consultar Y Compartir Información Contenida En Las Bases De Datos Financieras, Crediticias, Comerciales, De Servicios Y Las Provenientes De Otros Países.** ${CP} autoriza expresa e irrevocablemente a **${c.nombre.toUpperCase()}**, libre y voluntariamente, para que reporte a la Asociación Bancaria y de Entidades Financieras de Colombia ASOBANCARIA, LISTAS ROS o a cualquier otro operador y/o fuente de información legalmente establecido, toda la información referente a su comportamiento como contraparte que se relacione con el nacimiento, ejecución, modificación, liquidación y/o extinción de las obligaciones que se deriven del presente contrato, y que podrá reflejarse en las bases de datos de la UIAF, CIFIN o de cualquier otro operador y/o fuente de información legalmente establecida.`);
  p(`La permanencia de la información estará sujeta a los principios, términos, y condiciones consagradas en la Ley 1266 de 2008 y demás normas que la modifiquen, aclaren o reglamenten. Así mismo, ${CP} autoriza, expresa e irrevocablemente a ${A} para que consulte toda la información financiera, crediticia, comercial, de servicios, jurídica, y la proveniente de otros países, atinente a las relaciones comerciales que ${CP} tenga con el sistema financiero, comercial y de servicios, o de cualquier sector, tanto en Colombia como en el exterior, con sujeción a los principios, términos y condiciones consagrados en la Ley 1266 de 2008 y demás normas que la modifiquen, aclaren o reglamenten.`);
  p(`**Parágrafo:** La presente autorización se extiende para que ${A} pueda compartir o circular información que corresponda al desarrollo de las actividades de ${CP} con terceros, bien sea que estos ostenten la condición de fuentes de información, operadores de información o usuarios, con quienes ${CP} tenga vínculos jurídicos de cualquier naturaleza, con sujeción a los principios, términos y condiciones consagrados en la Ley 1266 de 2008 y demás normas que la modifiquen, aclaren o reglamenten.`);

  // DÉCIMA SEGUNDA
  p(`**DÉCIMA SEGUNDA. Información Confidencial.** Se considera información confidencial cualquier información técnica, financiera, comercial y estratégica y cualquier información relacionada con las operaciones de negocios presentes y futuros, condiciones financieras de ${A}, bien sea que dicha información sea escrita, oral o visual, la cual haya sido catalogada, marcada o anunciada como confidencial por **${c.nombre.toUpperCase()}** al momento de exponerla ante ${CP}, así como, y principalmente, la información que lleguen a obtener de sus clientes y proveedores.`);
  p(`De manera particular, pero sin limitarse a ello, se tendrá como confidencial todo lo relacionado con datos e información financiera de ${A}, estados financieros, libros contables, información y detalles sobre el modelo de negocio, datos de clientes, datos de proveedores; información suministrada en documentación física, enviada por correo electrónico, por sistemas de chat, almacenada virtualmente en espacios web (nube, drive o similares), información revelada de forma verbal vía telefónica o en reuniones llevadas a cabo presencialmente o por medio de plataformas virtuales. También se considerará como confidencial, para los efectos del presente contrato, los diseños, know how, procesos de producción, conceptos, resultados de investigación y desarrollo, fichas técnicas, métodos de análisis, métodos de trabajo en general, calidad, tecnología de procesamiento. Igualmente serán tenidos como información confidencial los secretos industriales en los términos de la legislación colombiana e internacional aplicable y vigente.`);
  p(`En adelante, cualquier información relacionada con ${A} deberá ser tenida como confidencial. Incluirá, sin limitarse, toda la información y datos que **${alias} y LA CONTRAPARTE** pudieran obtener o desarrollar como consecuencia de las actividades que se generen en desarrollo del objeto del presente contrato.`);
  p(`Cualquier información suministrada a cualquiera de ${P}, previa a la celebración del presente acuerdo y que haya sido anunciada como de carácter confidencial, se considerará como tal y estará sujeta a los términos del presente acuerdo.`);
  p('Se exceptúan de lo anterior los siguientes eventos:', { junto: true });
  letra('a', `Que haya sido de dominio público o sea publicada sin ninguna acción de ${CP}.`);
  letra('b', `Que antes de revelarla estuviera en posesión legítima de ${CP}.`);
  letra('c', 'Que posteriormente a la revelación de ésta, sea legalmente recibida de un tercero que tenga derechos para distribuir la información sin notificación de ninguna restricción de su derecho a revelarla posteriormente.');
  letra('d', `Que sea desarrollada independientemente o adquirida por ${CP} a través de personas que no han tenido directa ni indirectamente acceso o conocimiento de tal información confidencial.`);
  letra('e', `Que se revele con la aprobación previa y escrita de ${A}.`);
  letra('f', 'Que la revelación y/o divulgación de la información se realice en desarrollo o por mandato de una ley, decreto, sentencia judicial u orden de autoridad competente en ejercicio de sus funciones legales. En este caso, la parte obligada a divulgar la información confidencial se obliga a avisar inmediatamente haya tenido conocimiento de esta obligación a la otra parte de este convenio, para que pueda tomar las medidas necesarias para proteger su información confidencial, y de igual manera se compromete a tomar las medidas necesarias para atenuar los efectos de tal divulgación.');

  // DÉCIMA TERCERA
  p(`**DÉCIMA TERCERA. Propiedad de la Información.** ${CP} por este acto acusa recibo y acuerda que toda Información Confidencial de ${A} es propiedad exclusiva de esta, y que se revela únicamente con el propósito de facilitar a las partes el desarrollo de los temas de que trata este contrato.`);
  p(`La información Confidencial de ${A} deberá ser tratada como tal y resguardada bajo este aspecto por ${CP}, por un término de cinco (5) años, contados a partir de la fecha en que se entregue la información.`);
  p(`En ningún momento y por ninguna razón ${CP} se hará propietaria de la Información Confidencial suministrada por ${A}.`);

  // DÉCIMA CUARTA
  p(`**DÉCIMA CUARTA. Cláusula de Confidencialidad.** ${CP}, con la firma del presente contrato, se obliga a guardar absoluta reserva de la información y documentación de la cual llegare a tener conocimiento en desarrollo del presente contrato. En especial, no entregará, revelará, divulgará, exhibirá, mostrará, comunicará, utilizará y/o empleará con terceros, salvo autorización previa y expresa de ${A} información que tenga las características descritas en la cláusula decimosegunda de este contrato; esta solo podrá ser utilizada por ${CP} para dar cumplimiento a sus funciones y cumplir con las obligaciones derivadas de este contrato.`);
  p('Adicionalmente solo podrá reproducirse la Información Confidencial si ello resulta necesario para cumplir con el objeto del presente contrato y solo podrá darse a conocer a aquellos empleados, o asesores encargados del dictamen que tengan necesidad de conocerla para la mencionada finalidad. En caso de que se les entregue información confidencial a dichos empleados o asesores, se les deberá advertir su carácter confidencial y se les enterará de los términos de esta cláusula, los cuales deben aceptar y adherir por cualquier medio que permita probarse, antes de recibirla.');
  p('La información confidencial no puede ser utilizada para fines diferentes a los establecidos en el presente contrato. El incumplimiento de esta cláusula acarreará las sanciones civiles, penales y disciplinarias a que haya lugar.');
  p(`**Parágrafo.** La obligación de confidencialidad aquí descrita se mantendrá durante la vigencia del presente Contrato y dos (2) años más, e incluirá a los dependientes y asesores de ${CP} o, a quienes se les dé a conocer información sobre los acuerdos comerciales y operativos del objeto del presente contrato, en la medida en que ello resulte necesario para la ejecución de las obligaciones consagradas en el Contrato.`);

  // DÉCIMA QUINTA y SEXTA
  p(`**DÉCIMA QUINTA. Devolución de la Información.** ${CP} se compromete a devolver toda la información, documentos, bases de datos, manuales, libros, correspondencia, publicaciones, útiles y demás bienes de ${A} independiente del medio en que se aloje la información, físico, digital virtual relacionados con el objeto del contrato, y aquellos que contengan información confidencial, a la terminación del contrato y/o cuando lo solicite ${A}.`);
  p(`**DÉCIMA SEXTA. Eliminación de la Información.** ${CP} se compromete a eliminar toda la información entregada por ${A} a través de herramientas o mecanismos de borrado seguro, atendiendo las mejores prácticas de la industria en estos procesos, cuando este lo solicite y/o a la terminación del contrato, registrando el procedimiento en acta en la que se especifique el mecanismo utilizado, la cual debe ser entregada al responsable del contrato.`);

  // DÉCIMA SÉPTIMA
  p(`**DÉCIMA SÉPTIMA. Propiedad Intelectual, Uso de Marcas, Identidad Corporativa y Publicidad:** Cada una de ${P} garantiza que posee la licencia o la autorización para el uso de los programas, software, aplicativos, hardware que utiliza para la prestación de sus servicios o que los ha licenciado de forma legal. Por otra parte, las marcas, logos u otros nombres o marcas relacionadas que identifiquen a cada una de ${P} o su información, secretos, copyright o patentes, o demás derechos de propiedad intelectual de ${P}, son y permanecerán de su exclusiva propiedad, en consecuencia, no se entienden transferidos los derechos sobre estos con ocasión de la ejecución de los servicios contratados.`);
  p(`Ninguna de ${P} podrá utilizar el nombre, marcas, signos distintivos o reputación comercial ("goodwill") de la otra sin consentimiento escrito y previo.`);

  // DÉCIMA OCTAVA
  p(`**DÉCIMA OCTAVA. Subcontratación y Cesión.** ${CP} no podrá ceder, transferir o subcontratar sus derechos u obligaciones derivados de la presente relación contractual sin autorización previa y escrita de ${A}.`);
  p(`${A} podrá subcontratar parcial o totalmente las labores logísticas o técnicas necesarias, bajo su exclusiva responsabilidad y riesgo, sin que ello constituya cesión contractual.`);

  // DÉCIMA NOVENA
  p(`**DÉCIMA NOVENA. Responsabilidad e Indemnidad.** Cada una de ${P} será única y exclusiva responsable por los actos, omisiones o incumplimientos derivados de la ejecución de sus propias actividades en desarrollo del **Contrato de Colaboración Empresarial**, así como de las actuaciones de sus empleados, contratistas, agentes o subcontratistas, y se obliga a mantener indemne a la otra parte, a sus accionistas, filiales, subordinadas, matrices, vinculadas, aliados estratégicos y clientes, frente a cualquier reclamación, acción judicial o extrajudicial, litigio, sanción, daño o perjuicio, de cualquier naturaleza, que tenga origen directa o indirectamente en hechos u omisiones atribuibles a su gestión o a la de su personal, agentes o dependientes.`);
  p('En consecuencia, **cada parte** asumirá bajo su cuenta y riesgo la defensa jurídica, técnica y económica de las reclamaciones, demandas o investigaciones que se promuevan contra ella o contra la otra parte con ocasión de los hechos que le sean imputables, debiendo soportar los costos, honorarios, gastos y expensas que se generen, incluidos los relativos a abogados, peritos, testigos, aseguradoras o cualquier otro concepto necesario para la atención del proceso o trámite correspondiente.');
  p(`Esta obligación de mantener indemne subsistirá más allá del término de vigencia del contrato, por todo el tiempo en que cualquiera de ${P}, sus filiales o clientes puedan ser requeridos o vinculados en razón de hechos ocurridos durante la ejecución de la colaboración.`);
  p(`En caso de que cualquiera de ${P} sea demandada, requerida o afectada por una reclamación derivada de actuaciones atribuibles a la otra, podrá llamarla en garantía o denunciar el pleito, conforme a las disposiciones procesales vigentes, y la parte responsable deberá intervenir en el proceso, coadyuvar la defensa y asumir la totalidad de los costos que ello implique.`);
  p(`Ninguna de ${P} podrá exigir a la otra compensación, reembolso o reconocimiento económico alguno por los gastos que le corresponda asumir en virtud de esta cláusula.`);
  p('**Parágrafo. Responsabilidad frente a actuaciones administrativas y sanciones.** Cada parte será responsable frente a las autoridades administrativas, fiscales, cambiarias, ambientales o de control —incluidas la **DIAN, UIAF, ANM, Ministerio de Minas y Energía, Ministerio de Ambiente y Desarrollo Sostenible,** y demás entidades competentes— por las sanciones, multas, decomisos o medidas que se deriven de incumplimientos legales, inexactitudes, falsedades o irregularidades en la información o documentación aportada dentro de las operaciones objeto de la colaboración. En tales casos, la parte causante del incumplimiento deberá mantener indemne y liberar de toda responsabilidad a la otra parte y a sus vinculadas, asumiendo directamente la defensa y los costos que correspondan hasta la resolución definitiva del asunto.');

  // VIGÉSIMA y siguientes
  p(`**VIGÉSIMA. Fuerza Mayor.** Ninguna de ${P} será responsable por el incumplimiento de sus obligaciones cuando este derive de un evento de fuerza mayor o caso fortuito, debidamente probado, tales como actos de autoridad, conflictos sociales, fallas del sistema financiero, desastres naturales o cualquier otra causa ajena a su control.`);
  p('La parte afectada deberá notificar por escrito dentro de las cuarenta y ocho (48) horas siguientes a la ocurrencia del evento.');
  p('**VIGÉSIMA PRIMERA. Cláusula Penal.** En caso de incumplimiento grave o reiterado de las obligaciones esenciales del presente contrato, la parte incumplida deberá pagar a la parte cumplida, a título de cláusula penal compensatoria, una suma equivalente a doscientos (200) salarios mínimos mensuales legales vigentes (SMMLV), sin perjuicio de la facultad de reclamar los perjuicios adicionales que se llegaren a demostrar.');
  p(`**VIGÉSIMA SEGUNDA. Solución de Controversias.** Toda diferencia que surja entre las Partes por la interpretación, ejecución, terminación, en los balances y cruce de cuentas parciales y final, o en las consecuencias futuras del mismo y en general, sobre los derechos y obligaciones que para las mismas emanan durante su vigencia o después de su terminación, se solucionará en primera instancia, por arreglo directo. La solución acordada constará en un documento, acuerdo formal de transacción, suscrito por ${P}.`);
  p('Si a pesar del acercamiento, o si transcurrieren más de quince (15) días hábiles sin lograr el escenario de arreglo directo, y por tanto las partes no logren llegar a un arreglo, convienen someter el conflicto a audiencia de conciliación en el Centro de Conciliación de la Cámara de Comercio de Medellín para Antioquia.');

  p('**VIGÉSIMA TERCERA. Domicilio, Ley Aplicable y Notificaciones.** Para todos los efectos legales, el domicilio contractual será la ciudad de Medellín, Antioquia, y el contrato se regirá por las leyes de la República de Colombia.');
  p('Las notificaciones se entenderán válidas en las siguientes direcciones:', { junto: true });
  b.push(...bloquesDeNotificacion(c.nombre.toUpperCase(), c.correo, c.direccion, c.telefono));
  b.push(...bloquesDeNotificacion(e.nombre, e.correo, e.direccion, e.celular));

  p(`**VIGÉSIMA CUARTA. Anexos.** Hace parte integral del presente contrato el documento denominado "__Anexo Técnico – Métodos y Criterios de Liquidación y Reparto de Utilidades o Rendimientos__", junto con los acuerdos comerciales que se suscriban entre ${P} para cada operación específica.`);
  p('Dichos anexos se entenderán incorporados al contrato como normas complementarias de su ejecución.');
  p(`**VIGÉSIMA QUINTA. Divisibilidad.** Si cualquiera de las disposiciones de este Contrato, en cualquier momento, se llegase a considerar inválida o inejecutable en virtud de las leyes vigentes, ${P} procederán a modificar dicha disposición, de manera de lograr el propósito de esta dentro del límite permitido por la ley.`);
  p(`**VIGÉSIMA SEXTA. Integridad y Vigencia.** El presente contrato constituye el acuerdo total entre ${P}, reemplaza cualquier comunicación o entendimiento previo y solo podrá modificarse mediante documento escrito firmado por ambas partes.`);
  p(`Las Partes hemos elaborado, leído y estudiado de manera detenida los términos y el contenido del presente Contrato y manifestamos estar de acuerdo con todas sus condiciones y las aceptamos en todo su alcance. En consecuencia, se firma en dos (2) ejemplares del mismo tenor y valor, en la ciudad de ${e.ciudad_firma}, a los ${f.dia} días del mes de ${f.mes} de ${f.anio}.`);

  // Firmas
  if (juridica) {
    b.push({ t: 'firma', lineas: [`**${c.nombre.toUpperCase()}**`, c.representante_nombre.toUpperCase(), `C.C. ${conMiles(c.representante_documento)}`, 'Representante Legal'] });
  } else {
    b.push({ t: 'firma', lineas: [`**${c.nombre.toUpperCase()}**`, documentoDe(c).replace(/^Nit\. No\./, 'NIT')] });
  }
  b.push({ t: 'firma', lineas: [`**${e.nombre}**`, e.representante_nombre, `C.C. ${conMiles(e.representante_documento)}`, 'Representante Legal'] });

  b.push({ t: 'anexo' });
  return b;
}

module.exports = { VERSION, ALIAS_POR_DEFECTO, aliasSugerido, membrete, construirContrato };
