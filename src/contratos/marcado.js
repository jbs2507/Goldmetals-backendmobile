/** Convierte "texto **negrilla** y __cursiva__" en [{ texto, negrita, cursiva }]. */
function aRuns(x) {
  const runs = [];
  let negrita = false;
  let cursiva = false;
  for (const parte of String(x).split(/(\*\*|__)/)) {
    if (parte === '**') negrita = !negrita;
    else if (parte === '__') cursiva = !cursiva;
    else if (parte) runs.push({ texto: parte, negrita, cursiva });
  }
  return runs;
}

/** Quita lo que rompería el formato si viniera de un dato escrito por una persona (los ** y __ del texto). */
const limpiarTexto = (v) => String(v ?? '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();

module.exports = { aRuns, limpiarTexto };
