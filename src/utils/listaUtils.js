/** Minúsculas y sin tildes: "Cédula" y "cedula" se consideran iguales al buscar. */
const normalizar = (valor) =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** ¿Alguno de los campos de la fila contiene el texto buscado? */
function coincideBusqueda(fila, campos, buscar) {
  const q = normalizar(buscar);
  if (!q) return true;
  return campos.some((c) => normalizar(fila[c]).includes(q));
}

/** Solo acepta textos: ?estado=a&estado=b (que llega como lista) se ignora. */
const soloTexto = (v) => (typeof v === 'string' ? v.trim() : '');

module.exports = { normalizar, coincideBusqueda, soloTexto };
