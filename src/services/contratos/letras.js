const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco',
  'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve', 'treinta', 'treinta y uno'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** 2 -> "dos (02)" */
const diaEnLetras = (d) => `${UNIDADES[d]} (${String(d).padStart(2, '0')})`;

/** "2026-09-02" -> { dia: "dos (02)", mes: "septiembre", anio: "2026" } */
function partesDeFecha(iso) {
  const [anio, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  return { dia: diaEnLetras(dia), mes: MESES[mes - 1], anio: String(anio) };
}

/** "2026-09-02" -> "02/09/2026" */
const fechaCorta = (iso) => {
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

/** Pone los puntos de miles: "8071610" -> "8.071.610"; "901828719-1" -> "901.828.719-1". Si no es solo números, lo deja igual. */
function conMiles(valor) {
  const v = String(valor ?? '').trim();
  const m = /^(\d+)(-\d+)?$/.exec(v.replace(/\./g, ''));
  if (!m) return v;
  return m[1].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (m[2] || '');
}

module.exports = { diaEnLetras, partesDeFecha, fechaCorta, conMiles };
