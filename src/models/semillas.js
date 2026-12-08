// Datos iniciales SOLO para las pruebas automáticas (sin base de datos).
// En producción estos mismos datos los carga db/02_datos_iniciales.sql en Supabase.
const roles = [
  { id_rol: 1, nombre: 'Administrador', descripcion: 'Acceso total: puede ver y editar todo el sistema.', sistema: true, estado: 'ACTIVO' },
  { id_rol: 2, nombre: 'Contador', descripcion: 'Solo consulta: ve información general y descarga documentos.', sistema: false, estado: 'ACTIVO' },
  { id_rol: 3, nombre: 'Abogado', descripcion: 'Solo consulta: ve información general y descarga documentos.', sistema: false, estado: 'ACTIVO' },
];

const modulos = [
  { id_modulo: 1, nombre: 'Dashboard', grupo: 'Principal', solo_ver: true },
  { id_modulo: 2, nombre: 'Roles', grupo: 'Configuracion', solo_ver: false },
  { id_modulo: 3, nombre: 'Usuarios', grupo: 'Configuracion', solo_ver: false },
  { id_modulo: 4, nombre: 'Insumos', grupo: 'Compras', solo_ver: false },
  { id_modulo: 5, nombre: 'Proveedores', grupo: 'Compras', solo_ver: false },
  { id_modulo: 6, nombre: 'Compras', grupo: 'Compras', solo_ver: false },
  { id_modulo: 7, nombre: 'Empleados', grupo: 'Produccion', solo_ver: false },
  { id_modulo: 8, nombre: 'Produccion', grupo: 'Produccion', solo_ver: false },
  { id_modulo: 9, nombre: 'Clientes', grupo: 'Ventas', solo_ver: false },
  { id_modulo: 10, nombre: 'Pedidos', grupo: 'Ventas', solo_ver: false },
  { id_modulo: 11, nombre: 'Ventas', grupo: 'Ventas', solo_ver: false },
  { id_modulo: 12, nombre: 'Minas', grupo: 'Compras', solo_ver: false },
  { id_modulo: 13, nombre: 'Abonos', grupo: 'Ventas', solo_ver: false },
  { id_modulo: 14, nombre: 'Leyes', grupo: 'Compras', solo_ver: false },
];

const privilegios = [
  { id_privilegio: 1, nombre: 'VER' },
  { id_privilegio: 2, nombre: 'CREAR' },
  { id_privilegio: 3, nombre: 'EDITAR' },
  { id_privilegio: 4, nombre: 'ELIMINAR' },
  { id_privilegio: 5, nombre: 'DESCARGAR' },
];

const datosSensibles = [
  { id_dato_sensible: 1, nombre: 'PRECIOS', descripcion: 'Precios, totales, pagos, saldos y regalías' },
  { id_dato_sensible: 2, nombre: 'CANTIDADES', descripcion: 'Pesos, stock, cantidades y leyes' },
  { id_dato_sensible: 3, nombre: 'ESTADISTICAS', descripcion: 'KPIs, gráficas y resúmenes del Dashboard y de los módulos' },
];

// Administrador: todo (el Dashboard solo VER). Contador y Abogado: VER en los módulos operativos y DESCARGAR.
const rolPermiso = [];
const agregar = (id_rol, m, p) =>
  rolPermiso.push({ id: rolPermiso.length + 1, id_rol, id_modulo: m.id_modulo, id_privilegio: p.id_privilegio });
for (const m of modulos) {
  for (const p of privilegios) if (!m.solo_ver || p.nombre === 'VER') agregar(1, m, p);
}
for (const idRol of [2, 3]) {
  for (const m of modulos.filter((x) => x.grupo !== 'Configuracion')) {
    for (const p of privilegios) {
      if (p.nombre === 'VER' || (p.nombre === 'DESCARGAR' && !m.solo_ver)) agregar(idRol, m, p);
    }
  }
}

const rolDatoSensible = [
  { id: 1, id_rol: 1, id_dato_sensible: 1 },
  { id: 2, id_rol: 1, id_dato_sensible: 2 },
  { id: 3, id_rol: 1, id_dato_sensible: 3 },
];

const usuariosRoles = [
  { id: 1, id_usuario: 1, id_rol: 1 },
  { id: 2, id_usuario: 2, id_rol: 2 },
  { id: 3, id_usuario: 3, id_rol: 3 },
];

module.exports = { roles, modulos, privilegios, datosSensibles, rolPermiso, rolDatoSensible, usuariosRoles };
