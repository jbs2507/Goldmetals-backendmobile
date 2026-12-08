/* ============================================================
   16. VENTAS: VARIAS POR PEDIDO
   El indice UX_ventas_pedido solo dejaba UNA venta vigente por pedido. Pero un pedido puede traer dos materiales (oro y arenas
   polimetalicas) y se vende cada uno por separado, o por partes: la segunda venta fallaba con "Ya existe un registro con esos datos".
   El servicio ya valida que no se venda mas de lo que trae el pedido ni mas de lo producido, asi que el indice unico sobra.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar. Se puede repetir sin problema.
   ============================================================ */
DROP INDEX IF EXISTS public.UX_ventas_pedido;

CREATE INDEX IF NOT EXISTS IX_ventas_pedido
ON public.ventas(id_pedido)
WHERE id_pedido IS NOT NULL AND estado <> 'ANULADA';
