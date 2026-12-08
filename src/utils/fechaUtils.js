const ZONA = 'America/Bogota';

// Crear un Intl.DateTimeFormat cuesta ~0,15 ms; antes se creaba uno nuevo en CADA llamada, y los listados lo llaman una vez por fila
// (20.000 movimientos de inventario = 3 segundos solo en esto). Se crea uno por zona horaria y se reutiliza: el resultado es el mismo.
const formateadores = new Map();
function formateadorDe(zona) {
  let f = formateadores.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' });
    formateadores.set(zona, f);
  }
  return f;
}

/** Fecha de hoy (YYYY-MM-DD) en hora de Colombia, no en UTC (después de las 7 p. m. UTC ya es "mañana"). */
function hoyISO(ahora = new Date(), zona = ZONA) {
  return formateadorDe(zona).format(ahora);
}

/** Suma meses a una fecha YYYY-MM-DD. Si el día no existe en el mes destino, usa el último (31 ene + 1 mes = 28/29 feb). */
function sumarMeses(iso, meses) {
  const [anio, mes, dia] = iso.split('-').map(Number);
  const indice = (mes - 1) + meses;
  const anioDestino = anio + Math.floor(indice / 12);
  const mesDestino = ((indice % 12) + 12) % 12; // 0-11
  const ultimoDia = new Date(Date.UTC(anioDestino, mesDestino + 1, 0)).getUTCDate();
  const diaDestino = Math.min(dia, ultimoDia);
  const p = (n) => String(n).padStart(2, '0');
  return `${anioDestino}-${p(mesDestino + 1)}-${p(diaDestino)}`;
}

module.exports = { hoyISO, sumarMeses, ZONA };
