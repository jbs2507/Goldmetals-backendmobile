/**
 * Caché corta (en memoria) del "contexto" de cada usuario: usuario + rol + permisos.
 *
 * Por qué existe: `autenticar` consultaba la base en CADA petición (usuario, rol y permisos). Una pantalla que
 * dispara 4 o 5 peticiones a la vez hacía 12-15 consultas a la base remota, y cada una cuesta un viaje de ida y vuelta.
 *
 * Cómo se mantiene seguro:
 *  - Vive pocos segundos (AUTH_CACHE_TTL_MS, por defecto 15 s), así un usuario o rol inactivado deja de servir casi al instante.
 *  - Los cambios de contraseña y de perfil la invalidan al momento (ver perfilService y recuperacionService).
 *  - Peticiones simultáneas del mismo usuario comparten UNA sola consulta.
 *  - Se renueva por detrás: cuando una entrada pasa la mitad de su vida y el usuario sigue activo, se vuelve a leer en
 *    segundo plano. Así quien está usando el sistema NUNCA espera la consulta (antes, cada 15 s una petición pagaba el
 *    viaje completo a la base). El límite de seguridad no cambia: un usuario inactivado deja de servir en menos de 15 s.
 *  - En pruebas (NODE_ENV=test) viene apagada para que los tests vean siempre datos frescos.
 *
 * Si otro servicio cambia el estado o el rol de un usuario (usuarioService, rolService...), conviene que llame a
 * `invalidar(id_usuario)` (o `limpiar()` si cambian los permisos de un rol) para que el cambio rija de inmediato.
 */
const POR_DEFECTO = process.env.NODE_ENV === 'test' ? 0 : 15000;
const TTL_MS = Number(process.env.AUTH_CACHE_TTL_MS ?? POR_DEFECTO);
const MAX_ENTRADAS = 500;

const entradas = new Map(); // id_usuario -> { promesa, vence, hora, renovando }

/** Devuelve el contexto del usuario; si no está fresco en caché, llama a `cargar()` (una sola vez aunque lo pidan varios). */
async function obtener(idUsuario, cargar) {
  if (!(TTL_MS > 0)) return cargar();

  const ahora = Date.now();
  const previa = entradas.get(idUsuario);
  if (previa && previa.vence > ahora) {
    // Ya pasó la mitad de su vida: se sirve lo que hay y se renueva por detrás (sin hacer esperar a nadie).
    if (!previa.renovando && ahora - previa.hora > TTL_MS / 2) renovar(idUsuario, previa, cargar);
    return previa.promesa;
  }

  if (entradas.size >= MAX_ENTRADAS) entradas.delete(entradas.keys().next().value);

  const entrada = { promesa: null, vence: ahora + TTL_MS, hora: ahora, renovando: false };
  entrada.promesa = cargar().catch((e) => {
    if (entradas.get(idUsuario) === entrada) entradas.delete(idUsuario); // un error nunca se queda en caché
    throw e;
  });
  entradas.set(idUsuario, entrada);
  return entrada.promesa;
}

/** Vuelve a leer el contexto en segundo plano y, si nadie invalidó mientras tanto, reemplaza la entrada. */
function renovar(idUsuario, previa, cargar) {
  previa.renovando = true;
  cargar()
    .then((dato) => {
      if (entradas.get(idUsuario) !== previa) return; // lo invalidaron (o ya lo reemplazaron): este dato puede ser viejo
      const ahora = Date.now();
      entradas.set(idUsuario, { promesa: Promise.resolve(dato), vence: ahora + TTL_MS, hora: ahora, renovando: false });
    })
    .catch(() => {}) // si falla, la entrada actual sigue sirviendo hasta que venza
    .finally(() => { previa.renovando = false; });
}

/** Olvida al usuario: su próxima petición lee la base. Llamar cuando cambie su contraseña, perfil, estado o rol. */
const invalidar = (idUsuario) => entradas.delete(Number(idUsuario));

/** Olvida a todos (por ejemplo, cuando se editan los permisos de un rol). */
const limpiar = () => entradas.clear();

module.exports = { obtener, invalidar, limpiar, TTL_MS };
