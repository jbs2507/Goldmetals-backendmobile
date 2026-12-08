const Usuario = require('../models/Usuario');
const Rol = require('../models/Rol');
const { ci } = require('../models/criterios');
const { transaccion } = require('../config/db');
const { rolAdmin } = require('../config/auth');
const { hashPassword } = require('../utils/passwordUtils');
const cacheContexto = require('../utils/cacheContexto');
const usuarioService = require('./usuarioService');

const igual = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/**
 * Deja listo al administrador principal con el correo, el nombre y la contraseña indicados (los usa `npm run crear-admin`).
 *  - Si ya hay un Administrador con ese correo: le pone la contraseña nueva.
 *  - Si no, y existe el administrador anterior (correoAnterior): le cambia el correo y la contraseña. Es la MISMA cuenta,
 *    así conserva su identificador y todo lo que haya hecho en el sistema.
 *  - Si no existe ninguno: lo crea.
 * Un correo que ya usa alguien que NO es Administrador se rechaza (para no convertir a otra persona en administrador).
 * Cambiar la contraseña cierra las sesiones abiertas de esa cuenta.
 * Devuelve { accion: 'actualizado' | 'renombrado' | 'creado', usuario }.
 */
async function configurarAdminPrincipal({ correo, nombre, contrasena, correoAnterior }) {
  const rol = await Rol.findOne({ nombre: ci(rolAdmin) });
  if (!rol) throw new Error(`No existe el rol "${rolAdmin}": revisa que se hayan cargado los catálogos`);

  const hash = await hashPassword(contrasena);
  const destino = await Usuario.findOne({ correo: ci(correo) });

  if (destino) {
    const rolDestino = await usuarioService.rolDeUsuario(destino.id_usuario);
    if (!rolDestino || !igual(rolDestino.nombre, rolAdmin)) {
      throw new Error(`El correo ${correo} ya lo usa otro usuario que no es Administrador. Elige otro correo o cámbialo desde el módulo Usuarios.`);
    }
    const campos = { contrasena: hash, estado: 'ACTIVO', intentos_fallidos: 0, bloqueado_hasta: null };
    if (nombre) campos.nombre_completo = nombre;
    const actualizado = await Usuario.update(destino.id_usuario, campos);
    cacheContexto.invalidar(destino.id_usuario);
    return { accion: 'actualizado', usuario: actualizado };
  }

  const anterior = correoAnterior && !igual(correoAnterior, correo) ? await Usuario.findOne({ correo: ci(correoAnterior) }) : null;
  if (anterior) {
    const campos = { correo, contrasena: hash, estado: 'ACTIVO', intentos_fallidos: 0, bloqueado_hasta: null };
    if (nombre) campos.nombre_completo = nombre;
    const actualizado = await transaccion(async () => {
      const r = await Usuario.update(anterior.id_usuario, campos);
      await usuarioService.asignarRol(anterior.id_usuario, rol.id_rol);
      return r;
    });
    cacheContexto.invalidar(anterior.id_usuario);
    return { accion: 'renombrado', usuario: actualizado };
  }

  const creado = await usuarioService.crear({
    nombre_completo: nombre || 'Administrador',
    correo,
    telefono: '',
    contrasena,
    estado: 'ACTIVO',
    rol: rolAdmin,
  });
  return { accion: 'creado', usuario: creado };
}

module.exports = { configurarAdminPrincipal };
