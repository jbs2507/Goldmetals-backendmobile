/**
 * Convierte filas en un CSV que Excel abre bien (con BOM para las tildes y separador de coma).
 * Las celdas que empiezan con = + - @ se marcan con una comilla para que Excel no las ejecute como fórmula.
 */
function celda(valor) {
  if (valor === null || valor === undefined) return '';
  let t = valor instanceof Date ? valor.toISOString() : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** columnas: [{ campo: 'nombre', titulo: 'Nombre' }, ...] */
function aCsv(columnas, filas) {
  const encabezado = columnas.map((c) => celda(c.titulo)).join(',');
  const cuerpo = filas.map((f) => columnas.map((c) => celda(f[c.campo])).join(','));
  return `\uFEFF${[encabezado, ...cuerpo].join('\r\n')}\r\n`;
}

module.exports = { aCsv, celda };
