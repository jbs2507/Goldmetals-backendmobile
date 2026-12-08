/**
 * Reglas de identidad de una persona (nombre + correo) entre usuarios y empleados:
 *  - el mismo correo NO puede estar a nombre de otra persona,
 *  - el mismo nombre NO puede aparecer con otro correo.
 * Así no se duplican personas ni se "pisa" el correo de alguien con otro nombre.
 * Todo se compara sin importar mayúsculas, tildes ni espacios de más.
 */
const normalizar = (v) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const quien = (o) => (o.origen === 'usuario' ? 'un usuario' : 'un empleado');

/**
 * candidato: { nombre, correo }.  otros: [{ nombre, correo, origen: 'usuario' | 'empleado' }] (todo menos la persona misma).
 * Devuelve { campo, mensaje } con el primer choque, o null si no hay ninguno. Sin correo no hay nada que comparar.
 */
function conflictoIdentidad(candidato, otros) {
  const nombre = normalizar(candidato.nombre);
  const correo = normalizar(candidato.correo);
  if (!correo) return null;

  for (const o of otros) {
    if (normalizar(o.correo) !== correo) continue;
    return normalizar(o.nombre) === nombre
      ? { campo: 'correo', mensaje: `Esta persona ya está registrada como ${quien(o)} con ese correo` }
      : { campo: 'correo', mensaje: `Este correo ya pertenece a ${quien(o)} llamado «${o.nombre}»` };
  }
  for (const o of otros) {
    const otroCorreo = normalizar(o.correo);
    if (otroCorreo && normalizar(o.nombre) === nombre) {
      return {
        campo: 'nombre_completo',
        mensaje: `«${o.nombre}» ya está registrado como ${quien(o)} con otro correo (${o.correo}). Usa ese correo o un nombre diferente`,
      };
    }
  }
  return null;
}

module.exports = { normalizar, conflictoIdentidad };
