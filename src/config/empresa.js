/**
 * Datos fijos de M&M Metals Gold S.A.S. para el contrato de colaboración (la parte que NO cambia entre clientes).
 * Si algún dato cambia (representante, dirección, teléfonos), se corrige aquí y los contratos nuevos salen con el cambio;
 * los ya generados conservan los datos con los que se hicieron.
 */
module.exports = {
  nombre: 'SOCIEDAD M & M METALS GOLD S.A.S.',
  nit: '901598923-8',
  domicilio: 'Medellín (Antioquia)',
  representante_nombre: 'MARIA TOMASA SALCEDO BETANCUR',
  representante_documento: '1098692690',
  representante_identificada: 'identificada', // "identificado" si el representante es hombre
  correo: 'm.metalsgoldsas@gmail.com',
  direccion: 'Calle 8 B 65 191',
  celular: '3127637962 – 3116025384',
  // Ciudad donde se firma (aparece en el cierre del contrato).
  ciudad_firma: 'Medellín, Antioquia',
};
