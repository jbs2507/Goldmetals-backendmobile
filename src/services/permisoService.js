const Usuario = require('../models/Usuario');
const Rol = require('../models/Rol');
const Modulo = require('../models/Modulo');
const Privilegio = require('../models/Privilegio');
const DatoSensible = require('../models/DatoSensible');
const RolPermiso = require('../models/RolPermiso');
const RolDatoSensible = require('../models/RolDatoSensible');
const UsuarioRol = require('../models/UsuarioRol');
const { transaccion, query } = require('../config/db');
const env = require('../config/env');
const cacheContexto = require('../utils/cacheContexto');
const crearCacheRefrescante = require('../utils/cacheRefrescante');
const { ValidationError } = require('../errors');

// Un permiso se escribe "modulo.accion" (compras.ver) y un dato sensible "datos.precios",
// igual que en la web. Los ids son el nombre del catálogo en minúscula.
const slug = (nombre) => nombre.toLowerCase();
const clave = (modulo, accion) => `${modulo}.${accion}`;

// Los catálogos (módulos, privilegios, datos sensibles) casi nunca cambian: se guardan un minuto y se renuevan por detrás
// (ver cacheRefrescante), así ninguna petición espera a releerlos. Los permisos de cada rol SÍ se leen siempre frescos.
// En pruebas la caché va apagada.
const VIDA_CACHE_MS = env.CATALOGOS_CACHE_MS;
const cacheCatalogos = crearCacheRefrescante(async () => {
  const [privilegios, modulos, datos] = await Promise.all([Privilegio.findAll(), Modulo.findAll(), DatoSensible.findAll()]);
  return { privilegios, modulos, datos };
}, VIDA_CACHE_MS);

const catalogos = () => cacheCatalogos.obtener();
const limpiarCache = () => cacheCatalogos.limpiar();

/** Catálogo que usa el formulario de roles: módulos (con sus acciones), privilegios y datos sensibles. */
async function catalogo() {
  const c = await catalogos();
  const privilegios = c.privilegios.map((p) => ({ id_privilegio: p.id_privilegio, id: slug(p.nombre), nombre: p.nombre }));
  const modulos = c.modulos.map((m) => ({
    id_modulo: m.id_modulo,
    id: slug(m.nombre),
    nombre: m.nombre,
    grupo: m.grupo,
    solo_ver: m.solo_ver,
    acciones: (m.solo_ver ? privilegios.filter((p) => p.id === 'ver') : privilegios).map((p) => p.id),
  }));
  const datos = c.datos.map((d) => ({ id_dato_sensible: d.id_dato_sensible, id: slug(d.nombre), nombre: d.nombre, descripcion: d.descripcion }));
  return { modulos, privilegios, datos_sensibles: datos };
}

/** Todos los permisos posibles (los tiene siempre el rol de sistema). */
async function todosLosPermisos() {
  const c = await catalogo();
  return [
    ...c.modulos.flatMap((m) => m.acciones.map((a) => clave(m.id, a))),
    ...c.datos_sensibles.map((d) => `datos.${d.id}`),
  ].sort();
}

/**
 * Permisos configurados para el rol (aunque el rol esté inactivo).
 * `filas` (opcional) es una promesa [permisos, datos sensibles] ya pedida a la base, para que no esperen a que se lea el rol.
 */
async function permisosGuardados(rol, filas = null) {
  if (rol.sistema) return todosLosPermisos();
  const [c, [permisos, sensibles]] = await Promise.all([
    catalogos(),
    filas || Promise.all([RolPermiso.findAll({ id_rol: rol.id_rol }), RolDatoSensible.findAll({ id_rol: rol.id_rol })]),
  ]);
  const modulos = new Map(c.modulos.map((m) => [m.id_modulo, slug(m.nombre)]));
  const privilegios = new Map(c.privilegios.map((p) => [p.id_privilegio, slug(p.nombre)]));
  const datos = new Map(c.datos.map((d) => [d.id_dato_sensible, slug(d.nombre)]));
  const acciones = permisos.map((f) => clave(modulos.get(f.id_modulo), privilegios.get(f.id_privilegio)));
  const datosDelRol = sensibles.map((f) => `datos.${datos.get(f.id_dato_sensible)}`);
  return [...acciones, ...datosDelRol].sort();
}

/**
 * Permisos de VARIOS roles a la vez con 2 consultas en total (en vez de 2 por rol).
 * Devuelve Map(id_rol -> permisos[]). Sirve para listados.
 */
async function permisosDeRoles(roles) {
  const resultado = new Map();
  const normales = roles.filter((r) => !r.sistema);
  if (roles.some((r) => r.sistema)) {
    const todos = await todosLosPermisos();
    for (const r of roles) if (r.sistema) resultado.set(r.id_rol, todos);
  }
  if (!normales.length) return resultado;

  const [c, permisos, sensibles] = await Promise.all([catalogos(), RolPermiso.findAll(), RolDatoSensible.findAll()]);
  const modulos = new Map(c.modulos.map((m) => [m.id_modulo, slug(m.nombre)]));
  const privilegios = new Map(c.privilegios.map((p) => [p.id_privilegio, slug(p.nombre)]));
  const datos = new Map(c.datos.map((d) => [d.id_dato_sensible, slug(d.nombre)]));
  const porRol = new Map(normales.map((r) => [r.id_rol, []]));
  for (const f of permisos) porRol.get(f.id_rol)?.push(clave(modulos.get(f.id_modulo), privilegios.get(f.id_privilegio)));
  for (const f of sensibles) porRol.get(f.id_rol)?.push(`datos.${datos.get(f.id_dato_sensible)}`);
  for (const [id, lista] of porRol) resultado.set(id, lista.sort());
  return resultado;
}

/** Permisos que realmente tiene quien usa el rol: un rol inactivo (o ausente) no otorga ninguno. */
async function permisosEfectivos(rol) {
  if (!rol || rol.estado !== 'ACTIVO') return [];
  return permisosGuardados(rol);
}

/** Lanza 400 si alguna clave no existe (por ejemplo "dashboard.crear": el Dashboard solo tiene VER). */
async function validarPermisos(claves) {
  const validas = new Set(await todosLosPermisos());
  const invalidas = [...new Set(claves)].filter((c) => !validas.has(c));
  if (invalidas.length) {
    throw new ValidationError('Hay permisos inválidos', invalidas.map((c) => ({ campo: 'permisos', mensaje: `Permiso no válido: ${c}` })));
  }
}

/**
 * Reemplaza todos los permisos de un rol por la lista recibida (todo o nada).
 * Se insertan todos juntos en UNA consulta (antes era una por permiso: un rol con muchos permisos tardaba segundos en guardarse).
 * nuevo: el rol acaba de crearse, no hay nada que borrar.
 */
async function reemplazarPermisos(id_rol, claves, { nuevo = false } = {}) {
  await validarPermisos(claves);
  const unicas = [...new Set(claves)];
  const c = await catalogos();
  const modulos = new Map(c.modulos.map((m) => [slug(m.nombre), m.id_modulo]));
  const privilegios = new Map(c.privilegios.map((p) => [slug(p.nombre), p.id_privilegio]));
  const datos = new Map(c.datos.map((d) => [slug(d.nombre), d.id_dato_sensible]));

  const acciones = [];
  const sensibles = [];
  for (const k of unicas) {
    const [parte1, parte2] = k.split('.');
    if (parte1 === 'datos') sensibles.push({ id_rol, id_dato_sensible: datos.get(parte2) });
    else acciones.push({ id_rol, id_modulo: modulos.get(parte1), id_privilegio: privilegios.get(parte2) });
  }

  await transaccion(async () => {
    if (!nuevo) {
      await RolPermiso.removeWhere({ id_rol });
      await RolDatoSensible.removeWhere({ id_rol });
    }
    await RolPermiso.createMany(acciones);
    await RolDatoSensible.createMany(sensibles);
  });
  cacheContexto.limpiar(); // los permisos del rol cambiaron: que rijan ya
}

/** Quita todos los permisos de un rol (al eliminarlo). */
async function borrarPermisos(id_rol) {
  await RolPermiso.removeWhere({ id_rol });
  await RolDatoSensible.removeWhere({ id_rol });
}

/**
 * Usuario + su rol + permisos efectivos, leídos en el momento (así los cambios de rol aplican de inmediato).
 * Con PostgreSQL todo viene en UNA sola consulta (usuario, rol y los ids de sus permisos): antes eran tres viajes seguidos
 * a la base remota, y esa espera la pagaba cada vez que vencía la caché del usuario.
 */
async function contextoDeUsuario(id_usuario) {
  if (!/^\d+$/.test(String(id_usuario))) return { usuario: null, rol: null, permisos: [] };
  if (env.DB_MODE === 'postgres') return contextoPostgres(Number(id_usuario));

  // Pruebas automáticas (datos en memoria): el camino de siempre.
  const [usuario, vinculo] = await Promise.all([Usuario.findById(id_usuario), UsuarioRol.findOne({ id_usuario })]);
  if (!usuario) return { usuario: null, rol: null, permisos: [] };
  const rol = vinculo ? await Rol.findById(vinculo.id_rol) : null;
  return { usuario, rol, permisos: await permisosEfectivos(rol) };
}

const tabla = (nombre) => `"${env.DB_SCHEMA}"."${nombre}"`;

async function contextoPostgres(id_usuario) {
  // El catálogo (en caché) se pide a la vez que la consulta: si hubiera que releerlo, no suma otro viaje.
  const [r, c] = await Promise.all([
    query(
      `SELECT u.*,
              r.id_rol      AS rol__id_rol,
              r.nombre      AS rol__nombre,
              r.descripcion AS rol__descripcion,
              r.sistema     AS rol__sistema,
              r.estado      AS rol__estado,
              ARRAY(SELECT rp.id_modulo::text || ':' || rp.id_privilegio::text
                      FROM ${tabla('rol_permiso')} rp WHERE rp.id_rol = r.id_rol) AS rol__permisos,
              ARRAY(SELECT rd.id_dato_sensible
                      FROM ${tabla('rol_dato_sensible')} rd WHERE rd.id_rol = r.id_rol) AS rol__datos
         FROM ${tabla('usuarios')} u
         LEFT JOIN ${tabla('usuarios_roles')} ur ON ur.id_usuario = u.id_usuario
         LEFT JOIN ${tabla('roles')} r ON r.id_rol = ur.id_rol
        WHERE u.id_usuario = $1
        LIMIT 1`,
      [id_usuario],
    ),
    catalogos(),
  ]);
  const fila = r.rows[0];
  if (!fila) return { usuario: null, rol: null, permisos: [] };

  const usuario = {};
  const campos = {};
  for (const [k, v] of Object.entries(fila)) {
    if (k.startsWith('rol__')) campos[k.slice(5)] = v;
    else usuario[k] = v;
  }
  if (campos.id_rol === null || campos.id_rol === undefined) return { usuario, rol: null, permisos: [] };

  const { permisos: idsPermisos, datos: idsDatos, ...rol } = campos;
  // Un rol inactivo no otorga ningún permiso; el de sistema (Administrador) los tiene todos.
  if (rol.estado !== 'ACTIVO') return { usuario, rol, permisos: [] };
  if (rol.sistema) return { usuario, rol, permisos: await todosLosPermisos() };

  const modulos = new Map(c.modulos.map((m) => [m.id_modulo, slug(m.nombre)]));
  const privilegios = new Map(c.privilegios.map((p) => [p.id_privilegio, slug(p.nombre)]));
  const datos = new Map(c.datos.map((d) => [d.id_dato_sensible, slug(d.nombre)]));
  const acciones = idsPermisos.map((par) => {
    const [m, p] = par.split(':').map(Number);
    return clave(modulos.get(m), privilegios.get(p));
  });
  const sensibles = idsDatos.map((id) => `datos.${datos.get(id)}`);
  return { usuario, rol, permisos: [...acciones, ...sensibles].sort() };
}

/** Deja listos los catálogos (para que la primera persona en entrar no espere a leerlos). */
const precalentar = () => Promise.all([catalogos(), todosLosPermisos()]).catch(() => {});

module.exports = {
  catalogo, todosLosPermisos, permisosGuardados, permisosDeRoles, permisosEfectivos,
  validarPermisos, reemplazarPermisos, borrarPermisos, contextoDeUsuario, limpiarCache, precalentar,
};
