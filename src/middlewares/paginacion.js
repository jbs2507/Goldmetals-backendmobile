/**
 * Paginación opcional de los listados (GET que devuelven un arreglo).
 *   GET /api/clientes?limite=50&pagina=2
 * Sin `limite` no cambia nada (la web actual sigue recibiendo la lista completa). Con `limite`, responde solo esa página y manda:
 *   X-Total-Count (total de registros), X-Pagina, X-Limite.
 * El tope de `limite` es 500. Reduce lo que viaja por la red y lo que la app tiene que procesar; es lo que más pesa en el celular.
 */
const TOPE = 500;

function paginacion(req, res, next) {
  if (req.method !== 'GET' || req.query.limite === undefined) return next();
  const limite = Math.min(TOPE, Math.max(1, Number.parseInt(req.query.limite, 10) || 50));
  const pagina = Math.max(1, Number.parseInt(req.query.pagina, 10) || 1);
  const json = res.json.bind(res);
  res.json = (cuerpo) => {
    if (!Array.isArray(cuerpo) || res.statusCode >= 400) return json(cuerpo);
    res.set({ 'X-Total-Count': String(cuerpo.length), 'X-Pagina': String(pagina), 'X-Limite': String(limite) });
    return json(cuerpo.slice((pagina - 1) * limite, pagina * limite));
  };
  return next();
}

module.exports = { paginacion, TOPE };
