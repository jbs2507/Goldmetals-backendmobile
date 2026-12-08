/* ============================================================
   09. PEDIDOS: NOMBRE DEL PRODUCTO
   La columna detalles_pedido.producto solo guarda el tipo (ORO_LINGOTE o ARENAS_POLIMETALICAS).
   El nombre que escribe la persona ("Oro en lingote 1 kg", "Metalpolietileno"...) va en nombre_producto.
   Es opcional ejecutarlo: el backend hace lo mismo solo al arrancar. Se puede repetir sin problema.
   ============================================================ */
ALTER TABLE public.detalles_pedido ADD COLUMN IF NOT EXISTS nombre_producto VARCHAR(150) NULL;
