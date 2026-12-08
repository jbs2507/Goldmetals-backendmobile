/**
 * Caché de UN solo valor que se renueva POR DETRÁS (en memoria).
 *
 * Por qué existe: los catálogos (módulos, privilegios, tipos de documento...) casi no cambian, pero con una caché normal
 * la primera petición después de que vence tenía que esperar un viaje completo a la base remota (~0,3-1 s). Aquí, cuando
 * el dato ya pasó la mitad de su vida, la siguiente petición lo recibe al instante y a la vez lo renueva en segundo plano:
 * quien usa el sistema nunca espera a que el catálogo se vuelva a leer.
 *
 *  - ttlMs <= 0 la apaga (se usa en las pruebas: siempre datos frescos).
 *  - limpiar() olvida el valor, y descarta cualquier renovación que estuviera en curso (no puede "resucitar" un dato viejo).
 *  - Un error nunca se queda guardado; si falla la renovación por detrás se sigue usando el valor actual hasta que venza.
 */
function crearCacheRefrescante(cargar, ttlMs) {
  let entrada = null; // { promesa, hora }
  let renovando = false;
  let generacion = 0;

  function obtener() {
    if (!(ttlMs > 0)) return cargar();

    const ahora = Date.now();
    if (entrada && ahora - entrada.hora < ttlMs) {
      if (!renovando && ahora - entrada.hora > ttlMs / 2) {
        renovando = true;
        const g = generacion;
        cargar()
          .then((dato) => {
            if (g === generacion) entrada = { promesa: Promise.resolve(dato), hora: Date.now() };
          })
          .catch(() => {})
          .finally(() => { renovando = false; });
      }
      return entrada.promesa;
    }

    const propia = { hora: ahora, promesa: null };
    propia.promesa = cargar().catch((e) => {
      if (entrada === propia) entrada = null;
      throw e;
    });
    entrada = propia;
    return propia.promesa;
  }

  function limpiar() {
    generacion += 1;
    entrada = null;
  }

  return { obtener, limpiar };
}

module.exports = crearCacheRefrescante;
